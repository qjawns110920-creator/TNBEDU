// 학습지 출제 대상(학생 단위) 계산: 지금 받은 학생 → 선생님이 고른 학생으로 바꾸려면 무엇을 해야 하나.
// 숙제(Assignment)는 반 단위로 저장되므로, 학생을 그 학생의 반 숙제에 더하거나 빼는 일로 바꾼다.
import { parseTargetIds } from "@/lib/assignment-targets";

export interface AssignmentState {
  id: string;
  classId: string;
  studentIds: string | null; // null = 반 전체
}

// 숙제마다 실제로 받는 학생(반 전체 숙제면 지금 그 반 학생 모두)
export function assignmentTargets(a: AssignmentState, enrolled: Map<string, string[]>): string[] {
  return parseTargetIds(a.studentIds) ?? enrolled.get(a.classId) ?? [];
}

// 학생 → 그 학생을 대상으로 하는 숙제 id들
export function currentAssignees(assignments: AssignmentState[], enrolled: Map<string, string[]>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const a of assignments) for (const s of assignmentTargets(a, enrolled)) out.set(s, [...(out.get(s) ?? []), a.id]);
  return out;
}

export interface AssignPlan {
  // 기존 숙제의 새 대상 전체(빈 배열이면 숙제를 지움). 바뀌는 숙제만 담는다
  update: { assignmentId: string; studentIds: string[] }[];
  removed: { assignmentId: string; studentId: string }[]; // 빠지는 학생(그 학생 제출 기록을 지울 때 씀)
  create: { classId: string; studentIds: string[] }[];
  unplaceable: string[]; // 반이 없는 학생(숙제는 반 단위라 낼 수 없음)
}

// assignments: 이 학습지의 (볼 수 있는 반의) 진행 중 숙제
// enrolled: 반 → 지금 다니는 학생들, studentClasses: 학생 → 다니는 반들(볼 수 있는 반만, 먼저 오는 반을 우선)
export function planAssignees(
  assignments: AssignmentState[],
  enrolled: Map<string, string[]>,
  studentClasses: Map<string, string[]>,
  wanted: Iterable<string>
): AssignPlan {
  const want = new Set(wanted);
  const current = currentAssignees(assignments, enrolled);
  const byClass = new Map<string, AssignmentState>();
  for (const a of assignments) if (!byClass.has(a.classId)) byClass.set(a.classId, a); // 반마다 숙제 하나(여럿이면 첫 것)

  const adds = new Map<string, string[]>(); // 숙제 id 또는 "new:반" → 새로 받을 학생
  const unplaceable: string[] = [];
  for (const s of want) {
    if (current.has(s)) continue;
    const classes = studentClasses.get(s) ?? [];
    const cls = classes.find((c) => byClass.has(c)) ?? classes[0];
    if (!cls) {
      unplaceable.push(s);
      continue;
    }
    const key = byClass.get(cls)?.id ?? `new:${cls}`;
    adds.set(key, [...(adds.get(key) ?? []), s]);
  }

  const update: AssignPlan["update"] = [];
  const removed: AssignPlan["removed"] = [];
  for (const a of assignments) {
    const before = assignmentTargets(a, enrolled);
    const gone = before.filter((s) => !want.has(s));
    const plus = adds.get(a.id) ?? [];
    if (!gone.length && !plus.length) continue;
    for (const studentId of gone) removed.push({ assignmentId: a.id, studentId });
    update.push({ assignmentId: a.id, studentIds: [...before.filter((s) => want.has(s)), ...plus] });
  }
  const create = [...adds]
    .filter(([k]) => k.startsWith("new:"))
    .map(([k, studentIds]) => ({ classId: k.slice(4), studentIds }));
  return { update, removed, create, unplaceable };
}

// 목록 버튼 글자: 아무도 없으면 "출제하기", 1명이면 이름, 여럿이면 "김단아 외 2명"
export function assigneeLabel(names: string[]): string {
  if (!names.length) return "출제하기";
  return names.length === 1 ? names[0] : `${names[0]} 외 ${names.length - 1}명`;
}
