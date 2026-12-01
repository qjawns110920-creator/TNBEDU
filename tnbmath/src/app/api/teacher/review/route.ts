import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff, classScopeWhere, canAccessClass } from "@/lib/api-auth";
import { recalcSubmission, syncWrongNote } from "@/lib/submission-recalc";

// 선생님 확인을 기다리는 주관식 답(규칙으로 판단하지 못한 답). 담당 반만.
// GET ?classId=(선택) → { items: [{ answerId, student, assignment, number, correct, selected, maxPoints, submittedAt }] }
export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const classId = new URL(request.url).searchParams.get("classId");
  if (classId && !(await canAccessClass(staff, classId))) {
    return NextResponse.json({ error: "담당 반이 아닙니다" }, { status: 403 });
  }
  const answers = await prisma.answer.findMany({
    where: {
      needsReview: true,
      submission: { assignment: classId ? { classId } : { class: classScopeWhere(staff) } },
    },
    select: {
      id: true,
      refId: true,
      selected: true,
      submission: {
        select: {
          submittedAt: true,
          student: { select: { name: true } },
          assignment: { select: { title: true, class: { select: { name: true } } } },
        },
      },
    },
    orderBy: { submission: { submittedAt: "asc" } },
    take: 200,
  });
  const items = await prisma.worksheetItem.findMany({
    where: { id: { in: [...new Set(answers.map((a) => a.refId))] } },
    select: { id: true, number: true, answer: true, points: true },
  });
  const byId = new Map(items.map((i) => [i.id, i]));
  return NextResponse.json({
    items: answers.map((a) => {
      const it = byId.get(a.refId);
      return {
        answerId: a.id,
        student: a.submission.student.name,
        className: a.submission.assignment.class.name,
        assignment: a.submission.assignment.title,
        number: it?.number ?? null,
        correct: it?.answer ?? "",
        selected: a.selected,
        maxPoints: it?.points ?? 0,
        submittedAt: a.submission.submittedAt,
      };
    }),
  });
}

// 확인 결과 저장: body { answerId, correct: boolean }
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.answerId !== "string" || typeof body?.correct !== "boolean") {
    return NextResponse.json({ error: "answerId와 correct가 필요해요" }, { status: 400 });
  }
  const ans = await prisma.answer.findUnique({
    where: { id: body.answerId },
    select: {
      id: true,
      refId: true,
      submissionId: true,
      submission: { select: { studentId: true, assignment: { select: { classId: true } } } },
    },
  });
  if (!ans) return NextResponse.json({ error: "답을 찾을 수 없어요" }, { status: 404 });
  if (!(await canAccessClass(staff, ans.submission.assignment.classId))) {
    return NextResponse.json({ error: "담당 반이 아닙니다" }, { status: 403 });
  }
  const item = await prisma.worksheetItem.findUnique({ where: { id: ans.refId }, select: { points: true } });
  const correct = body.correct as boolean;
  await prisma.answer.update({
    where: { id: ans.id },
    data: {
      isCorrect: correct,
      points: correct ? item?.points ?? 0 : 0,
      needsReview: false,
      feedback: correct ? "선생님 확인: 맞음" : "선생님 확인: 틀림",
    },
  });
  await syncWrongNote(ans.id, ans.submission.studentId, correct);
  const result = await recalcSubmission(ans.submissionId);
  return NextResponse.json({ ok: true, ...result });
}
