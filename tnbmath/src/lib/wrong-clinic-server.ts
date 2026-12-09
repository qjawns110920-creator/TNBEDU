// 오답 클리닉 — DB를 읽고 쓰는 부분(서버 전용). 고르는 규칙은 src/lib/wrong-clinic.ts
import { prisma } from "@/lib/db";
import type { SessionPayload } from "@/lib/auth";
import { classScopeWhere } from "@/lib/api-auth";
import { notifyStudentIds } from "@/lib/notify";
import { answerFromStoredValue, detectChoicesCount } from "@/lib/math-worksheet";
import { candidateWhere, TWIN_SELECT } from "@/lib/twin-candidates";
import { createBankWorksheet } from "@/lib/worksheet-create";
import { clinicRefText, clinicResolvedAnswerIds, clinicSince, planClinic, type ClinicGroup, type ClinicPeriod, type ClinicWrong } from "@/lib/wrong-clinic";

const PREVIEW_SELECT = { id: true, problemLatex: true, answer: true, unit: true, typeCode: true, difficulty: true, figureImageId: true } as const;
type PreviewProblem = { id: string; problemLatex: string; answer: string | null; unit: string | null; typeCode: string | null; difficulty: string | null; figureImageId: string | null };

export interface ClinicPlan {
  student: { id: string; name: string; grade: string };
  classes: { id: string; name: string }[]; // 숙제를 낼 수 있는 반(이 선생님이 볼 수 있는 반)
  wrongCount: number; // 기간 안 복습 안 한 오답 수(문항 기준)
  groups: (ClinicGroup & { source: PreviewProblem; problems: PreviewProblem[] })[];
  skipped: number; // 문제은행 문제가 아닌 학습지(정답만 입력)의 오답이라 클리닉을 못 만든 수
}

// 이 선생님이 볼 수 있는 학생인지(관리자는 전체, 담당 선생님은 자기 반 학생)
export async function staffStudent(staff: SessionPayload, studentId: string) {
  const student = await prisma.studentProfile.findUnique({ where: { id: studentId }, select: { id: true, name: true, grade: true } });
  if (!student) return null;
  const classes = (
    await prisma.enrollment.findMany({
      where: { studentId, status: "active", class: { active: true, ...classScopeWhere(staff) } },
      select: { class: { select: { id: true, name: true } } },
    })
  ).map((e) => e.class);
  if (staff.role !== "admin" && classes.length === 0) return null;
  return { student, classes };
}

export async function loadClinicPlan(staff: SessionPayload, studentId: string, period: ClinicPeriod, perWrong: number): Promise<ClinicPlan | null> {
  const who = await staffStudent(staff, studentId);
  if (!who) return null;
  const since = clinicSince(period);
  const notes = await prisma.wrongNote.findMany({
    where: { studentId, resolved: false, ...(since ? { createdAt: { gte: since } } : {}) },
    select: { answerId: true, createdAt: true, answer: { select: { refType: true, refId: true } } },
  });
  const itemIds = [...new Set(notes.filter((n) => n.answer.refType === "worksheet_item").map((n) => n.answer.refId))];
  const items = itemIds.length ? await prisma.worksheetItem.findMany({ where: { id: { in: itemIds } }, select: { id: true, mathProblemId: true } }) : [];
  const problemOfItem = new Map(items.map((it) => [it.id, it.mathProblemId]));
  const srcIds = [...new Set(items.map((it) => it.mathProblemId).filter((x): x is string => !!x))];
  const sources = srcIds.length ? await prisma.mathProblem.findMany({ where: { id: { in: srcIds } }, select: TWIN_SELECT }) : [];
  const srcById = new Map(sources.map((s) => [s.id, s]));

  const wrongs: ClinicWrong[] = [];
  let skipped = 0;
  for (const n of notes) {
    const pid = n.answer.refType === "worksheet_item" ? problemOfItem.get(n.answer.refId) : null;
    const problem = pid ? srcById.get(pid) : undefined;
    if (!problem) {
      skipped++;
      continue;
    }
    wrongs.push({ answerId: n.answerId, problem, wrongAt: n.createdAt.getTime() });
  }

  // 그 학생이 이미 푼(답을 낸) 문제는 넣지 않는다
  const answered = await prisma.answer.findMany({
    where: { refType: "worksheet_item", submission: { studentId } },
    select: { refId: true },
  });
  const answeredItems = [...new Set(answered.map((a) => a.refId))];
  const seen = answeredItems.length
    ? (await prisma.worksheetItem.findMany({ where: { id: { in: answeredItems } }, select: { mathProblemId: true } })).map((x) => x.mathProblemId).filter((x): x is string => !!x)
    : [];

  const cands = sources.length
    ? await prisma.mathProblem.findMany({ where: candidateWhere(sources), select: { ...TWIN_SELECT, answer: true }, take: 3000 })
    : [];
  const groups = planClinic(
    wrongs,
    cands.map((c) => ({ ...c, hasAnswer: !!c.answer?.trim() })),
    { perWrong, seenIds: seen }
  );
  const showIds = [...new Set(groups.flatMap((g) => [g.sourceId, ...g.picks.map((p) => p.id)]))];
  const shown = showIds.length ? await prisma.mathProblem.findMany({ where: { id: { in: showIds } }, select: PREVIEW_SELECT }) : [];
  const shownById = new Map(shown.map((p) => [p.id, p]));
  return {
    student: who.student,
    classes: who.classes,
    wrongCount: wrongs.length,
    skipped,
    groups: groups
      .filter((g) => shownById.has(g.sourceId))
      .map((g) => ({ ...g, source: shownById.get(g.sourceId)!, problems: g.picks.map((p) => shownById.get(p.id)).filter((p): p is PreviewProblem => !!p) })),
  };
}

export const clinicTitle = (name: string, now = new Date()) => `[오답 클리닉] ${name} ${now.getMonth() + 1}/${now.getDate()}`;

// 미리보기에서 고른 대로 학습지를 만들고 그 학생 한 명에게 숙제로 낸다.
// groups: [{ answerIds, problemIds }] — answerIds는 이 학생의 복습 안 한 오답이어야 한다(아니면 빼고 만든다).
export async function createClinic(
  staff: SessionPayload,
  studentId: string,
  input: { classId: string; title?: string; groups: { answerIds: string[]; problemIds: string[] }[] }
): Promise<{ worksheetId: string; assignmentId: string; count: number } | { error: string; status: number }> {
  const who = await staffStudent(staff, studentId);
  if (!who) return { error: "학생을 찾을 수 없거나 담당 학생이 아니에요", status: 404 };
  if (!who.classes.some((c) => c.id === input.classId)) return { error: "숙제를 낼 반을 골라 주세요", status: 400 };
  const allAnswerIds = [...new Set(input.groups.flatMap((g) => g.answerIds))];
  const okNotes = new Set(
    (await prisma.wrongNote.findMany({ where: { studentId, resolved: false, answerId: { in: allAnswerIds } }, select: { answerId: true } })).map((n) => n.answerId)
  );
  const seenProblem = new Set<string>();
  const rows: { problemId: string; answerIds: string[] }[] = [];
  for (const g of input.groups) {
    const answerIds = g.answerIds.filter((a) => okNotes.has(a));
    for (const pid of g.problemIds) {
      if (seenProblem.has(pid)) continue;
      seenProblem.add(pid);
      rows.push({ problemId: pid, answerIds });
    }
  }
  if (!rows.length) return { error: "넣을 문제가 없어요", status: 400 };
  if (rows.length > 200) return { error: "한 학습지는 200문제까지예요", status: 400 };
  const probs = await prisma.mathProblem.findMany({ where: { id: { in: rows.map((r) => r.problemId) } }, select: { id: true, answer: true, problemLatex: true } });
  const byId = new Map(probs.map((p) => [p.id, p]));
  if (rows.some((r) => !byId.get(r.problemId)?.answer?.trim())) return { error: "정답이 없는 문제가 있어요. 미리보기를 다시 불러 주세요.", status: 400 };

  const title = input.title?.trim() || clinicTitle(who.student.name);
  const made = await createBankWorksheet({
    title,
    grade: who.student.grade || null,
    category: "숙제",
    createdById: staff.sub,
    items: rows.map((r) => {
      const p = byId.get(r.problemId)!;
      return { mathProblemId: r.problemId, answer: answerFromStoredValue(p.answer!, detectChoicesCount(p.problemLatex), p.problemLatex), clinicOf: clinicRefText(r.answerIds) };
    }),
  });
  if ("error" in made) return { error: made.error, status: 400 };

  // 그 학생 한 명에게만(반 전체로 넓히지 않는다)
  const assessment = await prisma.assessment.create({ data: { subject: "math", type: "worksheet", worksheetId: made.worksheet.id, title } });
  const assignment = await prisma.assignment.create({
    data: { classId: input.classId, assessmentId: assessment.id, title, studentIds: JSON.stringify([studentId]) },
    select: { id: true },
  });
  await notifyStudentIds([studentId], { type: "new_assignment", title: "새 과제가 배정되었습니다", body: title });
  return { worksheetId: made.worksheet.id, assignmentId: assignment.id, count: rows.length };
}

// 채점이 바뀐 뒤 부른다: 이 제출이 오답 클리닉 학습지면, 그 오답의 클리닉 문항을 모두 맞힌 오답노트를 복습 완료로.
// (나중에 채점을 고쳐 틀림이 돼도 복습 완료를 되돌리지는 않는다 — 학생이 오답노트에서 직접 되돌릴 수 있음)
export async function resolveClinicNotes(submissionId: string): Promise<number> {
  const sub = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: { studentId: true, assignment: { select: { assessment: { select: { worksheetId: true } } } }, answers: { select: { refId: true, refType: true, isCorrect: true } } },
  });
  const wsId = sub?.assignment.assessment.worksheetId;
  if (!sub || !wsId) return 0;
  const items = await prisma.worksheetItem.findMany({ where: { worksheetId: wsId, clinicOf: { not: null } }, select: { id: true, clinicOf: true } });
  if (!items.length) return 0;
  const correct = new Set(sub.answers.filter((a) => a.refType === "worksheet_item" && a.isCorrect).map((a) => a.refId));
  const ids = clinicResolvedAnswerIds(items, correct);
  if (!ids.length) return 0;
  const r = await prisma.wrongNote.updateMany({ where: { studentId: sub.studentId, answerId: { in: ids }, resolved: false }, data: { resolved: true } });
  return r.count;
}

// 반 일괄: 반의 학생마다 따로 클리닉을 만들어 각자에게 숙제로 낸다(오답이 없거나 넣을 문제가 없으면 건너뜀).
export async function createClassClinics(staff: SessionPayload, classId: string, period: ClinicPeriod, perWrong: number) {
  const students = await prisma.enrollment.findMany({
    where: { classId, status: "active" },
    select: { student: { select: { id: true, name: true } } },
    orderBy: { student: { name: "asc" } },
  });
  const results: { studentId: string; name: string; count: number; worksheetId?: string; note?: string }[] = [];
  for (const { student } of students) {
    const plan = await loadClinicPlan(staff, student.id, period, perWrong);
    const groups = (plan?.groups ?? []).map((g) => ({ answerIds: g.answerIds, problemIds: g.problems.map((p) => p.id) })).filter((g) => g.problemIds.length);
    if (!plan || !groups.length) {
      results.push({ studentId: student.id, name: student.name, count: 0, note: plan?.wrongCount ? "넣을 문제가 없어요" : "복습 안 한 오답 없음" });
      continue;
    }
    const r = await createClinic(staff, student.id, { classId, groups });
    results.push("error" in r ? { studentId: student.id, name: student.name, count: 0, note: r.error } : { studentId: student.id, name: student.name, count: r.count, worksheetId: r.worksheetId });
  }
  return results;
}
