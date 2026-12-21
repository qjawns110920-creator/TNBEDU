// 숙제 진행 현황(누가 냈고 누가 안 냈는지, 평균, 선생님 확인 대기)을 한 곳에서 계산한다.
// 현황판과 대시보드 "오늘 할 일"이 같이 쓴다.
import { prisma } from "@/lib/db";

export interface StudentMini {
  id: string;
  name: string;
}

export interface ProgressInput {
  students: StudentMini[]; // 반의 재원생
  targetIds: string[] | null; // 지정 학생 과제면 대상 id, 반 전체면 null
  submissions: { studentId: string; score: number; totalPoints: number }[]; // 학생마다 최근 제출 하나 이상
}

export interface Progress {
  total: number;
  submittedCount: number;
  missing: StudentMini[];
  avgRate: number | null; // 낸 학생들의 평균 정답률(%)
}

// 순수 함수: 대상 학생 중 낸 학생·안 낸 학생, 평균 정답률
export function progressOf({ students, targetIds, submissions }: ProgressInput): Progress {
  const target = targetIds && targetIds.length > 0 ? students.filter((s) => targetIds.includes(s.id)) : students;
  const targetSet = new Set(target.map((s) => s.id));
  // 학생마다 가장 마지막(배열의 앞쪽이 최근이라고 가정하지 않고, 같은 학생은 한 번만)
  const latest = new Map<string, { score: number; totalPoints: number }>();
  for (const s of submissions) if (targetSet.has(s.studentId) && !latest.has(s.studentId)) latest.set(s.studentId, s);
  const missing = target.filter((s) => !latest.has(s.id));
  const rates = [...latest.values()].filter((s) => s.totalPoints > 0).map((s) => (s.score / s.totalPoints) * 100);
  return {
    total: target.length,
    submittedCount: target.length - missing.length,
    missing,
    avgRate: rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null,
  };
}

export function parseTargets(studentIds: string | null): string[] | null {
  if (!studentIds) return null;
  try {
    const ids = JSON.parse(studentIds);
    return Array.isArray(ids) && ids.length > 0 ? ids.filter((x) => typeof x === "string") : null;
  } catch {
    return null;
  }
}

export interface AssignmentProgress extends Progress {
  id: string;
  title: string;
  classId: string;
  className: string;
  dueAt: Date | null;
  assignedAt: Date;
  reviewCount: number; // 선생님 확인을 기다리는 주관식 답 수
}

// 반들의 진행 중인 숙제 현황
export async function loadAssignmentProgress(classWhere: Record<string, unknown>, assignmentWhere: Record<string, unknown> = {}): Promise<AssignmentProgress[]> {
  const classes = await prisma.class.findMany({
    where: { active: true, ...classWhere },
    select: {
      id: true,
      name: true,
      enrollments: { where: { status: "active" }, select: { student: { select: { id: true, name: true } } } },
    },
  });
  if (classes.length === 0) return [];
  const byClass = new Map(classes.map((c) => [c.id, c]));
  const assignments = await prisma.assignment.findMany({
    where: { classId: { in: classes.map((c) => c.id) }, active: true, isBook: false, ...assignmentWhere },
    select: {
      id: true,
      title: true,
      classId: true,
      dueAt: true,
      assignedAt: true,
      studentIds: true,
      submissions: { orderBy: { submittedAt: "desc" }, select: { studentId: true, score: true, totalPoints: true } },
    },
    orderBy: { assignedAt: "desc" },
  });
  const reviews = assignments.length
    ? await prisma.answer.findMany({
        where: { needsReview: true, submission: { assignmentId: { in: assignments.map((a) => a.id) } } },
        select: { submission: { select: { assignmentId: true } } },
      })
    : [];
  const reviewBy = new Map<string, number>();
  for (const r of reviews) reviewBy.set(r.submission.assignmentId, (reviewBy.get(r.submission.assignmentId) ?? 0) + 1);

  return assignments.map((a) => {
    const cls = byClass.get(a.classId)!;
    const p = progressOf({
      students: cls.enrollments.map((e) => e.student),
      targetIds: parseTargets(a.studentIds),
      submissions: a.submissions,
    });
    return {
      id: a.id,
      title: a.title,
      classId: a.classId,
      className: cls.name,
      dueAt: a.dueAt,
      assignedAt: a.assignedAt,
      reviewCount: reviewBy.get(a.id) ?? 0,
      ...p,
    };
  });
}
