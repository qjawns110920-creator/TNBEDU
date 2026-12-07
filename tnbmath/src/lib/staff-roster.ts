// 선생님이 볼 수 있는 반과 그 반 학생(관리자는 전체, 담당 선생님은 자기 반만).
// 학습지 출제하기·학생별 학습 화면이 같이 쓴다.
import { prisma } from "@/lib/db";
import { classScopeWhere } from "@/lib/api-auth";
import type { SessionPayload } from "@/lib/auth";

export interface RosterStudent {
  id: string;
  name: string;
  grade: string;
  classIds: string[];
}

export async function loadRoster(staff: SessionPayload) {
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
  const enrolled = new Map<string, string[]>(); // 반 → 학생들
  const studentClasses = new Map<string, string[]>(); // 학생 → 반들(반 목록 순서)
  const students = new Map<string, RosterStudent>();
  const classOrder = new Map(classIds.map((id, i) => [id, i]));
  for (const e of enrollments) {
    enrolled.set(e.classId, [...(enrolled.get(e.classId) ?? []), e.student.id]);
    studentClasses.set(e.student.id, [...(studentClasses.get(e.student.id) ?? []), e.classId]);
    const s = students.get(e.student.id) ?? { ...e.student, classIds: [] };
    s.classIds.push(e.classId);
    students.set(e.student.id, s);
  }
  for (const list of studentClasses.values()) list.sort((a, b) => (classOrder.get(a) ?? 0) - (classOrder.get(b) ?? 0));
  return { classes, classIds, enrolled, studentClasses, students };
}

export function sortedStudents(students: Map<string, RosterStudent>): RosterStudent[] {
  return [...students.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
}
