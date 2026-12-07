import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff, classScopeWhere } from "@/lib/api-auth";
import { notifyStudentIds } from "@/lib/notify";
import { currentAssignees, planAssignees, type AssignmentState } from "@/lib/worksheet-assignees";

// 학습지 출제하기(학생 단위로 내고 빼기)
// GET: 고를 수 있는 학생(볼 수 있는 반의 재원생) + 지금 받은 학생 + 이미 제출한 학생
// PUT { studentIds, dueAt? }: 받은 학생을 이 목록으로 맞춘다(새 학생은 그 반 숙제에 더하고, 빠진 학생은 제출 기록까지 지움)

async function loadState(worksheetId: string, staff: NonNullable<Awaited<ReturnType<typeof requireStaff>>>) {
  const classes = await prisma.class.findMany({
    where: { active: true, ...classScopeWhere(staff) },
    select: { id: true, name: true, grade: true },
    orderBy: [{ grade: "asc" }, { name: "asc" }],
  });
  const classIds = classes.map((c) => c.id);
  const enrollments = classIds.length
    ? await prisma.enrollment.findMany({
        where: { classId: { in: classIds }, status: "active" },
        select: { classId: true, student: { select: { id: true, name: true, grade: true } } },
        orderBy: { joinedAt: "asc" },
      })
    : [];
  const enrolled = new Map<string, string[]>();
  const studentClasses = new Map<string, string[]>();
  const students = new Map<string, { id: string; name: string; grade: string; classIds: string[] }>();
  const classOrder = new Map(classIds.map((id, i) => [id, i]));
  for (const e of enrollments) {
    enrolled.set(e.classId, [...(enrolled.get(e.classId) ?? []), e.student.id]);
    studentClasses.set(e.student.id, [...(studentClasses.get(e.student.id) ?? []), e.classId]);
    const s = students.get(e.student.id) ?? { ...e.student, classIds: [] };
    s.classIds.push(e.classId);
    students.set(e.student.id, s);
  }
  for (const list of studentClasses.values()) list.sort((a, b) => (classOrder.get(a) ?? 0) - (classOrder.get(b) ?? 0));

  const assignments = classIds.length
    ? await prisma.assignment.findMany({
        where: { active: true, classId: { in: classIds }, assessment: { worksheetId } },
        select: { id: true, classId: true, studentIds: true, dueAt: true },
        orderBy: { assignedAt: "asc" },
      })
    : [];
  return { classes, enrolled, studentClasses, students, assignments };
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const ws = await prisma.worksheet.findUnique({ where: { id }, select: { id: true, title: true, deletedAt: true } });
  if (!ws) return NextResponse.json({ error: "학습지를 찾을 수 없습니다" }, { status: 404 });

  const st = await loadState(id, staff);
  const assigned = [...currentAssignees(st.assignments, st.enrolled).keys()];
  const subs = st.assignments.length
    ? await prisma.submission.findMany({
        where: { assignmentId: { in: st.assignments.map((a) => a.id) }, status: { not: "in_progress" } },
        select: { studentId: true },
      })
    : [];
  return NextResponse.json({
    worksheet: { id: ws.id, title: ws.title },
    classes: st.classes,
    students: [...st.students.values()].sort((a, b) => a.name.localeCompare(b.name, "ko")),
    assigned,
    submitted: [...new Set(subs.map((s) => s.studentId))],
    dueAt: st.assignments.find((a) => a.dueAt)?.dueAt ?? null,
  });
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.studentIds)) return NextResponse.json({ error: "학생 목록이 필요합니다" }, { status: 400 });
  const ws = await prisma.worksheet.findUnique({ where: { id }, select: { id: true, title: true, deletedAt: true } });
  if (!ws) return NextResponse.json({ error: "학습지를 찾을 수 없습니다" }, { status: 404 });

  const st = await loadState(id, staff);
  // 볼 수 있는 반의 학생만 받는다
  const wanted = (body.studentIds as unknown[]).filter((x): x is string => typeof x === "string" && st.students.has(x));
  if (ws.deletedAt && wanted.some((s) => !currentAssignees(st.assignments, st.enrolled).has(s))) {
    return NextResponse.json({ error: "휴지통에 있는 학습지예요. 되살린 뒤 출제해 주세요." }, { status: 400 });
  }
  // dueAt: 문자열이면 그 날로, null이면 마감 없음, 없으면 기존 숙제 마감은 그대로
  const dueAt = body.dueAt === undefined ? undefined : body.dueAt ? new Date(body.dueAt) : null;
  if (dueAt && isNaN(dueAt.getTime())) return NextResponse.json({ error: "마감일이 올바르지 않아요" }, { status: 400 });

  const plan = planAssignees(st.assignments as AssignmentState[], st.enrolled, st.studentClasses, wanted);
  const asgById = new Map(st.assignments.map((a) => [a.id, a]));
  // 반 학생 전체와 같으면 "반 전체"로 저장(나중에 들어온 학생도 받음) — 숙제 내기(POST /api/assignments)와 같은 규칙
  const stored = (classId: string, ids: string[]) => {
    const all = st.enrolled.get(classId) ?? [];
    return ids.length === all.length && all.every((s) => ids.includes(s)) ? null : JSON.stringify(ids);
  };

  // 빠지는 학생의 제출 기록(답·오답노트는 함께 지워짐) + 성취도 기록
  for (const r of plan.removed) {
    const subs = await prisma.submission.findMany({ where: { assignmentId: r.assignmentId, studentId: r.studentId }, select: { id: true } });
    if (!subs.length) continue;
    const ids = subs.map((s) => s.id);
    await prisma.$transaction([
      prisma.achievementSnapshot.deleteMany({ where: { submissionId: { in: ids } } }),
      prisma.submission.deleteMany({ where: { id: { in: ids } } }),
    ]);
  }
  let deleted = 0;
  for (const u of plan.update) {
    const a = asgById.get(u.assignmentId)!;
    if (!u.studentIds.length) {
      const all = await prisma.submission.findMany({ where: { assignmentId: a.id }, select: { id: true } });
      await prisma.$transaction([
        prisma.achievementSnapshot.deleteMany({ where: { submissionId: { in: all.map((s) => s.id) } } }),
        prisma.assignment.delete({ where: { id: a.id } }),
      ]);
      deleted++;
      continue;
    }
    await prisma.assignment.update({
      where: { id: a.id },
      data: { studentIds: stored(a.classId, u.studentIds), ...(dueAt !== undefined ? { dueAt } : {}) },
    });
  }
  // 바뀌지 않은 기존 숙제도 마감일은 맞춘다
  if (dueAt !== undefined) {
    const untouched = st.assignments.filter((a) => !plan.update.some((u) => u.assignmentId === a.id)).map((a) => a.id);
    if (untouched.length) await prisma.assignment.updateMany({ where: { id: { in: untouched } }, data: { dueAt } });
  }
  for (const c of plan.create) {
    const assessment = await prisma.assessment.create({ data: { subject: "math", type: "worksheet", worksheetId: ws.id, title: ws.title } });
    await prisma.assignment.create({
      data: { classId: c.classId, assessmentId: assessment.id, title: ws.title, studentIds: stored(c.classId, c.studentIds), dueAt: dueAt ?? null },
    });
  }

  const before = currentAssignees(st.assignments, st.enrolled);
  const added = wanted.filter((s) => !before.has(s) && !plan.unplaceable.includes(s));
  if (added.length) await notifyStudentIds(added, { type: "new_assignment", title: "새 과제가 배정되었습니다", body: ws.title });

  return NextResponse.json({
    added: added.length,
    removed: new Set(plan.removed.map((r) => r.studentId)).size,
    deletedAssignments: deleted,
    unplaceable: plan.unplaceable,
    // 반영 뒤 받은 학생(화면 버튼 글자용)
    assignees: wanted.filter((s) => !plan.unplaceable.includes(s)).map((s) => st.students.get(s)!.name),
  });
}
