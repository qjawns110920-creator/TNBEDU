import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { classScopeWhere, requireStaff } from "@/lib/api-auth";
import { isTarget } from "@/lib/assignment-targets";
import { worksheetSummaries } from "@/lib/worksheet-list";
import { markOf } from "@/lib/teacher-marks";

// 학생 한 명에게 나간 학습지(숙제)와 채점 상태. 볼 수 있는 반의 숙제만.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const student = await prisma.studentProfile.findUnique({ where: { id }, select: { id: true, name: true, grade: true } });
  if (!student) return NextResponse.json({ error: "학생을 찾을 수 없습니다" }, { status: 404 });

  const scope = classScopeWhere(staff);
  const classIds = (
    await prisma.enrollment.findMany({ where: { studentId: id, status: "active", class: { active: true, ...scope } }, select: { classId: true } })
  ).map((e) => e.classId);
  // 반을 떠났어도 이미 낸(채점된) 숙제는 보여 준다
  const subs = await prisma.submission.findMany({
    where: { studentId: id, assignment: { class: scope } },
    orderBy: { startedAt: "desc" },
    include: { answers: { select: { refId: true, isCorrect: true, points: true, needsReview: true } } },
  });
  const latest = new Map<string, (typeof subs)[number]>();
  for (const s of subs) if (!latest.has(s.assignmentId)) latest.set(s.assignmentId, s);

  const asgs = await prisma.assignment.findMany({
    where: {
      OR: [{ classId: { in: classIds }, active: true }, { id: { in: [...latest.keys()] } }],
      assessment: { worksheetId: { not: null } },
      isBook: false, // 교재는 교재 탭에서
    },
    orderBy: { assignedAt: "desc" },
    include: {
      class: { select: { name: true } },
      assessment: { include: { worksheet: { select: { id: true, title: true, grade: true, category: true, items: { select: { mathProblemId: true } } } } } },
    },
  });
  const mine = asgs.filter((a) => latest.has(a.id) || isTarget(a.studentIds, id));
  const sums = await worksheetSummaries(mine.map((a) => a.assessment.worksheet!).filter((w, i, arr) => arr.findIndex((x) => x.id === w.id) === i));

  return NextResponse.json({
    student,
    assignments: mine.map((a) => {
      const w = a.assessment.worksheet!;
      const s = latest.get(a.id);
      return {
        id: a.id,
        title: a.title,
        className: a.class.name,
        assignedAt: a.assignedAt,
        dueAt: a.dueAt,
        worksheet: { id: w.id, title: w.title, grade: w.grade, category: w.category, itemCount: w.items.length, summary: sums.get(w.id) ?? "" },
        submission: s
          ? {
              status: s.status,
              score: s.score,
              totalPoints: s.totalPoints,
              itemCount: w.items.length,
              marked: s.answers.filter((x) => markOf(x) !== null).length,
              review: s.answers.filter((x) => x.needsReview).length,
            }
          : null,
      };
    }),
  });
}
