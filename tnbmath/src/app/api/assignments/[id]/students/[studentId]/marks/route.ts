import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff, canAccessClass } from "@/lib/api-auth";
import { isTarget } from "@/lib/assignment-targets";
import { buildMetas, loadAssignment } from "@/lib/submission-grade";
import { refreshMarkedSubmission } from "@/lib/marks-server";
import { markOf, summarizeMarks, type Mark } from "@/lib/teacher-marks";

// 선생님 터치 채점: 한 학생의 한 숙제를 문항마다 O / X / 취소로 채점한다(누를 때마다 바로 저장).
// - 학생이 앱에서 낸 답이 있으면 그 답을 보여 주고 O/X를 바꿀 수 있다.
// - 모든 문항을 채점하면 status "graded"(리포트·성취도에 반영), 그 전에는 "grading"(채점 중).
// - X면 오답노트에 넣고, O로 바꾸면 뺀다.

async function load(id: string, studentId: string) {
  const staff = await requireStaff();
  if (!staff) return { error: NextResponse.json({ error: "권한 없음" }, { status: 403 }) };
  const assignment = await loadAssignment(id);
  if (!assignment) return { error: NextResponse.json({ error: "과제를 찾을 수 없습니다" }, { status: 404 }) };
  if (!(await canAccessClass(staff, assignment.classId))) return { error: NextResponse.json({ error: "담당 반이 아닙니다" }, { status: 403 }) };
  const enrolled = await prisma.enrollment.findFirst({ where: { classId: assignment.classId, studentId, status: "active" }, select: { id: true } });
  const hasSub = await prisma.submission.count({ where: { assignmentId: id, studentId } });
  if (!hasSub && (!enrolled || !isTarget(assignment.studentIds, studentId))) {
    return { error: NextResponse.json({ error: "이 숙제를 받은 학생이 아닙니다" }, { status: 404 }) };
  }
  return { assignment };
}

function latestSubmission(assignmentId: string, studentId: string) {
  return prisma.submission.findFirst({
    where: { assignmentId, studentId },
    orderBy: { startedAt: "desc" },
    include: { answers: true },
  });
}

type Assignment = NonNullable<Awaited<ReturnType<typeof loadAssignment>>>;
type Sub = NonNullable<Awaited<ReturnType<typeof latestSubmission>>>;

async function view(assignment: Assignment, studentId: string, sub: Sub | null) {
  const metas = buildMetas(assignment);
  const items = assignment.assessment.worksheet?.items ?? [];
  const problemIds = items.map((i) => i.mathProblemId).filter((x): x is string => !!x);
  const problems = problemIds.length
    ? await prisma.mathProblem.findMany({
        where: { id: { in: problemIds } },
        select: {
          id: true,
          problemLatex: true,
          solution: true,
          typeCode: true,
          unit: true,
          difficulty: true,
          figureImageId: true,
          figureRedrawImageId: true,
          useFigureRedraw: true,
        },
      })
    : [];
  const pById = new Map(problems.map((p) => [p.id, p]));
  const byRef = new Map((sub?.answers ?? []).map((a) => [a.refId, a]));
  const student = await prisma.studentProfile.findUnique({ where: { id: studentId }, select: { id: true, name: true } });
  return {
    assignment: { id: assignment.id, title: assignment.title, assignedAt: assignment.assignedAt, dueAt: assignment.dueAt },
    student,
    status: sub?.status ?? null,
    submittedByStudent: !!sub && (sub.answers ?? []).some((a) => a.selected.trim() !== ""),
    items: metas.map((m, i) => {
      const a = byRef.get(m.refId);
      const it = items[i];
      return {
        refId: m.refId,
        number: m.order,
        correct: m.correct,
        maxPoints: m.maxPoints,
        selected: a?.selected ?? "",
        mark: markOf(a),
        review: !!a?.needsReview,
        problem: it?.mathProblemId ? (pById.get(it.mathProblemId) ?? null) : null,
      };
    }),
    summary: summarizeMarks(metas, sub?.answers ?? []),
  };
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string; studentId: string }> }) {
  const { id, studentId } = await params;
  const { assignment, error } = await load(id, studentId);
  if (error) return error;
  return NextResponse.json(await view(assignment, studentId, await latestSubmission(id, studentId)));
}

// body: { marks: [{ refId, mark: "O" | "X" | null }] }  (전체 정답/오답/취소는 모든 문항을 한 번에 보낸다)
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string; studentId: string }> }) {
  const { id, studentId } = await params;
  const { assignment, error } = await load(id, studentId);
  if (error) return error;
  const body = await request.json().catch(() => null);
  const metas = buildMetas(assignment);
  const metaByRef = new Map(metas.map((m) => [m.refId, m]));
  const marks: { refId: string; mark: Mark }[] = (Array.isArray(body?.marks) ? body.marks : []).filter(
    (m: { refId?: unknown; mark?: unknown }) => typeof m?.refId === "string" && metaByRef.has(m.refId) && (m.mark === "O" || m.mark === "X" || m.mark === null)
  );
  if (!marks.length) return NextResponse.json({ error: "채점할 문항이 없어요" }, { status: 400 });

  let sub = await latestSubmission(id, studentId);
  if (!sub) {
    // 종이로 푼 숙제: 선생님이 처음 누를 때 채점 기록을 만든다
    const created = await prisma.submission.create({
      data: { studentId, assignmentId: id, submittedAt: new Date(), status: "grading", itemCount: metas.length, totalPoints: metas.reduce((s, m) => s + m.maxPoints, 0) },
    });
    sub = { ...created, answers: [] };
  }
  const subId = sub.id;
  const existing = new Map(sub.answers.map((a) => [a.refId, a]));

  for (const { refId, mark } of marks) {
    const meta = metaByRef.get(refId)!;
    const a = existing.get(refId);
    if (mark === null) {
      if (!a) continue;
      await prisma.wrongNote.deleteMany({ where: { answerId: a.id } });
      // 학생이 쓴 답이 있으면 남기고 '채점 전'으로, 없으면 기록을 지운다
      if (a.selected.trim()) await prisma.answer.update({ where: { id: a.id }, data: { isCorrect: false, points: 0, needsReview: true, feedback: "선생님 채점 전" } });
      else await prisma.answer.delete({ where: { id: a.id } });
      continue;
    }
    const data = { isCorrect: mark === "O", points: mark === "O" ? meta.maxPoints : 0, needsReview: false, feedback: "선생님 채점" };
    const saved = a
      ? await prisma.answer.update({ where: { id: a.id }, data })
      : await prisma.answer.create({ data: { ...data, submissionId: subId, refType: meta.refType, refId, selected: "" } });
    if (mark === "O") await prisma.wrongNote.deleteMany({ where: { answerId: saved.id } });
    else if (!(await prisma.wrongNote.findUnique({ where: { answerId: saved.id } }))) await prisma.wrongNote.create({ data: { studentId, answerId: saved.id } });
  }

  const { summary, status } = await refreshMarkedSubmission(assignment, subId, studentId, sub.submittedAt);
  // 교재는 문항이 많아 문항 목록을 다시 보내지 않는다(화면은 점수·상태만 쓴다)
  if (assignment.isBook) return NextResponse.json({ summary, status });
  return NextResponse.json(await view(assignment, studentId, await latestSubmission(id, studentId)));
}
