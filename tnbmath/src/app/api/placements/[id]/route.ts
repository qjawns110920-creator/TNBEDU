import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { findMathType } from "@/lib/math-types";
import { analyzePlacement } from "@/lib/placement";
import { loadPlacement } from "@/lib/placement-store";

// 입학테스트 한 건: 응시자 정보, 문항별 답·정오, 단원·유형·난이도별 분석
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const t = await loadPlacement(id);
  if (!t) return NextResponse.json({ error: "응시 기록이 없어요" }, { status: 404 });

  const problems = await prisma.mathProblem.findMany({
    where: { id: { in: t.worksheet.items.map((i) => i.mathProblemId).filter((x): x is string => !!x) } },
    select: { id: true, unit: true, typeCode: true, difficulty: true },
  });
  const byProblem = new Map(problems.map((p) => [p.id, p]));
  const byItem = new Map(t.answers.map((a) => [a.worksheetItemId, a]));
  const items = t.worksheet.items.map((it) => {
    const p = it.mathProblemId ? byProblem.get(it.mathProblemId) : undefined;
    const typ = findMathType(p?.typeCode);
    const a = byItem.get(it.id);
    return {
      id: it.id,
      number: it.number,
      answer: it.answer,
      points: it.points,
      choicesCount: it.choicesCount,
      // 단원은 유형코드표의 단원 이름을 먼저, 없으면 문제에 적힌 단원
      unit: typ ? `${typ.course.name} ${typ.unit.name}` : p?.unit ?? null,
      type: typ ? typ.type.name : null,
      typeCode: p?.typeCode ?? null,
      difficulty: p?.difficulty ?? null,
      selected: a?.selected ?? null,
      isCorrect: a?.isCorrect ?? false,
      earned: a?.points ?? 0,
      needsReview: a?.needsReview ?? false,
      timeSpentMs: a?.timeSpentMs ?? null,
    };
  });
  const analysis =
    t.status === "submitted"
      ? analyzePlacement(
          items.map((it) => ({
            number: it.number,
            isCorrect: it.isCorrect,
            needsReview: it.needsReview,
            points: it.earned,
            maxPoints: it.points,
            unit: it.unit,
            type: it.type,
            difficulty: it.difficulty,
            timeSpentMs: it.timeSpentMs,
          }))
        )
      : null;
  const student = t.studentId
    ? await prisma.studentProfile.findUnique({ where: { id: t.studentId }, select: { id: true, name: true, user: { select: { username: true } } } })
    : null;
  return NextResponse.json({
    test: {
      id: t.id,
      mode: t.mode,
      status: t.status,
      accessCode: t.accessCode,
      codeExpiresAt: t.codeExpiresAt,
      name: t.name,
      grade: t.grade,
      school: t.school,
      parentPhone: t.parentPhone,
      consentAt: t.consentAt,
      startedAt: t.startedAt,
      submittedAt: t.submittedAt,
      memo: t.memo,
      piiDeletedAt: t.piiDeletedAt,
      registeredAt: t.registeredAt,
      student: student ? { id: student.id, name: student.name, username: student.user.username } : null,
      worksheet: { id: t.worksheet.id, title: t.worksheet.title, grade: t.worksheet.grade },
    },
    items,
    analysis,
  });
}

// 상담 메모 저장, 선생님 확인이 필요한 주관식 답을 맞음/틀림으로 정하기.
// body: { memo?: string, reviews?: { [worksheetItemId]: "correct" | "wrong" } }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const t = await loadPlacement(id);
  if (!t) return NextResponse.json({ error: "응시 기록이 없어요" }, { status: 404 });
  const body = await request.json().catch(() => ({}));

  const reviews = body.reviews && typeof body.reviews === "object" ? (body.reviews as Record<string, unknown>) : {};
  const pointsOf = new Map(t.worksheet.items.map((it) => [it.id, it.points]));
  const ops = [];
  for (const a of t.answers) {
    const v = reviews[a.worksheetItemId];
    if (v !== "correct" && v !== "wrong") continue;
    const ok = v === "correct";
    ops.push(
      prisma.placementAnswer.update({
        where: { id: a.id },
        data: { isCorrect: ok, points: ok ? pointsOf.get(a.worksheetItemId) ?? 0 : 0, needsReview: false, feedback: "선생님 채점" },
      })
    );
  }
  if (ops.length) await prisma.$transaction(ops);

  // 점수 다시 계산
  const answers = await prisma.placementAnswer.findMany({ where: { placementTestId: id }, select: { isCorrect: true, points: true } });
  const data: { memo?: string | null; score?: number; correctCount?: number } = {};
  if (typeof body.memo === "string") data.memo = body.memo.trim().slice(0, 2000) || null;
  if (ops.length) {
    data.score = answers.reduce((n, a) => n + a.points, 0);
    data.correctCount = answers.filter((a) => a.isCorrect).length;
  }
  if (Object.keys(data).length === 0) return NextResponse.json({ error: "바꿀 내용이 없습니다" }, { status: 400 });
  await prisma.placementTest.update({ where: { id }, data });
  return NextResponse.json({ ok: true });
}

// 응시 기록 지우기(잘못 시작한 응시 등). 학생으로 등록한 기록은 학생 기록이라 지우지 않는다.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const t = await prisma.placementTest.findUnique({ where: { id }, select: { studentId: true } });
  if (!t) return NextResponse.json({ error: "이미 지워진 기록이에요" }, { status: 404 });
  if (t.studentId) return NextResponse.json({ error: "학생으로 등록한 응시 기록은 지울 수 없어요" }, { status: 409 });
  await prisma.placementTest.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
