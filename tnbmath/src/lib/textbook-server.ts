// 교재 — DB를 읽고 쓰는 부분(서버 전용). 쪽 묶기·진도 같은 계산은 src/lib/textbook.ts
import { prisma } from "@/lib/db";
import type { SessionPayload } from "@/lib/auth";
import { canAccessClass } from "@/lib/api-auth";
import { isTarget, targetsWithout } from "@/lib/assignment-targets";
import { notifyStudentIds } from "@/lib/notify";
import { detectChoicesCount, answerFromStoredValue, choiceSet, sameChoices } from "@/lib/math-worksheet";
import { createBankWorksheet } from "@/lib/worksheet-create";
import { staffStudent } from "@/lib/wrong-clinic-server";
import { buildMetas, loadAssignment, type AssignmentWithItems } from "@/lib/submission-grade";
import { refreshMarkedSubmission } from "@/lib/marks-server";
import { isAnswerCorrect } from "@/lib/grading";
import { gradeFreeAnswer } from "@/lib/math-answer";
import { bookPages, bookSections, itemLabel, pageProgress, planBook, wrongSheetTitle, type ItemState } from "@/lib/textbook";

export const BOOK_SOURCE_TYPE = "교재";
const MAX_BOOK_ITEMS = 3000;

// ─── 교재 만들기 ───

// 교재로 만들 수 있는 출처(문제은행의 '교재' 문제): 출처마다 문제 수·쪽 있는 수·정답 있는 수
export async function listBookSources() {
  const where = { sourceType: BOOK_SOURCE_TYPE, source: { not: null } };
  const [all, paged, answered] = await Promise.all([
    prisma.mathProblem.groupBy({ by: ["source"], where, _count: { _all: true } }),
    prisma.mathProblem.groupBy({ by: ["source"], where: { ...where, sourcePage: { not: null } }, _count: { _all: true } }),
    prisma.mathProblem.groupBy({ by: ["source"], where: { ...where, answer: { not: null }, NOT: { answer: "" } }, _count: { _all: true } }),
  ]);
  const count = (rows: typeof all, s: string | null) => rows.find((r) => r.source === s)?._count._all ?? 0;
  return all
    .filter((r) => r.source)
    .map((r) => ({ source: r.source!, total: r._count._all, withPage: count(paged, r.source), withAnswer: count(answered, r.source) }))
    .sort((a, b) => a.source.localeCompare(b.source, "ko"));
}

export async function listBooks() {
  const books = await prisma.worksheet.findMany({
    where: { isBook: true, deletedAt: null },
    select: { id: true, title: true, grade: true, source: true, itemCount: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return books;
}

export async function createBook(input: { source: string; title: string; grade: string | null; createdById: string }) {
  const problems = await prisma.mathProblem.findMany({
    where: { source: input.source, sourceType: BOOK_SOURCE_TYPE },
    select: { id: true, sourcePage: true, number: true, label: true, unit: true, answer: true, problemLatex: true, grade: true, createdAt: true },
  });
  if (!problems.length) return { error: "이 출처의 교재 문제가 문제은행에 없어요" };
  const plan = planBook(problems);
  if (!plan.items.length) return { error: "쪽 번호와 정답이 모두 있는 문제가 없어요. 문제은행에서 쪽·정답을 먼저 채워 주세요." };
  if (plan.items.length > MAX_BOOK_ITEMS) return { error: `교재 한 권은 ${MAX_BOOK_ITEMS}문제까지예요` };
  const byId = new Map(problems.map((p) => [p.id, p]));
  const grades = [...new Set(problems.map((p) => p.grade).filter(Boolean))];
  const worksheet = await prisma.worksheet.create({
    data: {
      subject: "math",
      title: input.title.trim().slice(0, 120) || input.source,
      source: input.source,
      grade: input.grade || (grades.length === 1 ? grades[0] : null),
      isBook: true,
      createdById: input.createdById,
      itemCount: plan.items.length,
      items: {
        create: plan.items.map((it, i) => {
          const latex = byId.get(it.mathProblemId)!.problemLatex;
          const choicesCount = detectChoicesCount(latex);
          return {
            number: i + 1,
            answer: answerFromStoredValue(it.answer, choicesCount, latex, true), // 정답 여러 개도 모두
            points: 1, // 교재는 문항마다 1점(맞힌 수 = 점수)
            choicesCount,
            mathProblemId: it.mathProblemId,
            page: it.page,
            section: it.section,
            label: it.label,
          };
        }),
      },
    },
    select: { id: true, title: true, itemCount: true },
  });
  return { book: worksheet, noPage: plan.noPage, noAnswer: plan.noAnswer };
}

// ─── 학생에게 주기 ───

type LatestAnswers = { submissionId: string | null; answers: { id: string; refId: string; selected: string; isCorrect: boolean; needsReview: boolean }[] };

export async function latestAnswers(assignmentIds: string[], studentId: string): Promise<Map<string, LatestAnswers>> {
  const subs = assignmentIds.length
    ? await prisma.submission.findMany({
        where: { assignmentId: { in: assignmentIds }, studentId },
        orderBy: { startedAt: "desc" },
        select: { id: true, assignmentId: true, answers: { select: { id: true, refId: true, selected: true, isCorrect: true, needsReview: true } } },
      })
    : [];
  const out = new Map<string, LatestAnswers>();
  for (const s of subs) if (!out.has(s.assignmentId)) out.set(s.assignmentId, { submissionId: s.id, answers: s.answers });
  return out;
}

export function stateOf(a: { selected: string; isCorrect: boolean; needsReview: boolean } | undefined): ItemState {
  if (!a) return "none";
  if (a.needsReview) return a.selected.trim() ? "review" : "none";
  return a.isCorrect ? "O" : "X";
}

// 학생이 받은 교재(지정 학생으로 준 isBook 숙제) + 진도
async function booksOfStudent(studentId: string, classIds: string[]) {
  if (!classIds.length) return [];
  const asgs = await prisma.assignment.findMany({
    where: { isBook: true, active: true, classId: { in: classIds } },
    orderBy: { assignedAt: "asc" },
    select: {
      id: true,
      title: true,
      classId: true,
      studentIds: true,
      assignedAt: true,
      assessment: { select: { worksheet: { select: { id: true, items: { select: { id: true } } } } } },
    },
  });
  const mine = asgs.filter((a) => isTarget(a.studentIds, studentId) && a.assessment.worksheet);
  const latest = await latestAnswers(
    mine.map((a) => a.id),
    studentId
  );
  return mine.map((a) => {
    const itemIds = new Set(a.assessment.worksheet!.items.map((i) => i.id));
    const ans = (latest.get(a.id)?.answers ?? []).filter((x) => itemIds.has(x.refId));
    const byRef = new Map(ans.map((x) => [x.refId, x]));
    const p = pageProgress([...itemIds].map((id) => stateOf(byRef.get(id))));
    return { assignmentId: a.id, title: a.title, worksheetId: a.assessment.worksheet!.id, classId: a.classId, assignedAt: a.assignedAt, ...p };
  });
}

export async function staffStudentBooks(staff: SessionPayload, studentId: string) {
  const who = await staffStudent(staff, studentId);
  if (!who) return null;
  const books = await booksOfStudent(
    studentId,
    who.classes.map((c) => c.id)
  );
  return { student: who.student, classes: who.classes, books, available: await listBooks() };
}

export async function giveBook(staff: SessionPayload, studentId: string, input: { worksheetId: string; classId: string }) {
  const who = await staffStudent(staff, studentId);
  if (!who) return { error: "학생을 찾을 수 없거나 담당 학생이 아니에요", status: 404 };
  if (!who.classes.some((c) => c.id === input.classId)) return { error: "교재를 줄 반을 골라 주세요", status: 400 };
  const ws = await prisma.worksheet.findUnique({ where: { id: input.worksheetId }, select: { id: true, title: true, isBook: true, deletedAt: true } });
  if (!ws || !ws.isBook || ws.deletedAt) return { error: "교재를 찾을 수 없어요", status: 404 };
  const had = await booksOfStudent(
    studentId,
    who.classes.map((c) => c.id)
  );
  if (had.some((b) => b.worksheetId === ws.id)) return { error: "이미 이 학생에게 준 교재예요", status: 400 };
  const assessment = await prisma.assessment.create({ data: { subject: "math", type: "worksheet", worksheetId: ws.id, title: ws.title } });
  const assignment = await prisma.assignment.create({
    data: { classId: input.classId, assessmentId: assessment.id, title: ws.title, studentIds: JSON.stringify([studentId]), isBook: true },
    select: { id: true },
  });
  await notifyStudentIds([studentId], { type: "new_assignment", title: "새 교재가 나왔어요", body: `${ws.title} — 교재 탭에서 쪽마다 답을 내요` });
  return { assignmentId: assignment.id };
}

// ─── 쪽 보기(선생님·학생 공통 모양) ───

export interface BookViewItem {
  refId: string;
  label: string;
  page: number;
  correct: string;
  choicesCount: number | null;
  multi: number; // 객관식 정답 개수(2 이상이면 여러 개 고르기)
  selected: string;
  state: ItemState;
  problemId: string | null;
}

export function buildBookView(assignment: AssignmentWithItems, answers: LatestAnswers["answers"]) {
  return buildItemsView(assignment.assessment.worksheet?.items ?? [], answers);
}

type BookItemRow = NonNullable<AssignmentWithItems["assessment"]["worksheet"]>["items"][number];
type BookItemFields = Pick<BookItemRow, "id" | "number" | "page" | "section" | "label" | "answer" | "choicesCount" | "mathProblemId">;

// 문항 → 단원·쪽 묶음(학생 답이 없으면 모두 'none'). 수업 준비 → 교재 화면도 이것을 쓴다
export function buildItemsView(items: BookItemFields[], answers: LatestAnswers["answers"]) {
  const byRef = new Map(answers.map((a) => [a.refId, a]));
  const viewItems = items.map((it) => {
    const a = byRef.get(it.id);
    return {
      id: it.id,
      number: it.number,
      page: it.page,
      section: it.section,
      label: it.label,
      view: {
        refId: it.id,
        label: itemLabel(it),
        page: it.page ?? 0,
        correct: it.answer,
        choicesCount: it.choicesCount,
        multi: it.choicesCount ? Math.max(1, choiceSet(it.answer).length) : 0,
        selected: a?.selected ?? "",
        state: stateOf(a),
        problemId: it.mathProblemId,
      } satisfies BookViewItem,
    };
  });
  const sections = bookSections(viewItems).map((s) => ({
    title: s.title,
    pages: s.pages.map((p) => ({ page: p.page, progress: pageProgress(p.items.map((i) => i.view.state)), items: p.items.map((i) => i.view) })),
  }));
  const all = pageProgress(viewItems.map((i) => i.view.state));
  return { sections, progress: all };
}

// 선생님: 이 교재 숙제를 볼 수 있나(담당 반 + 받은 학생)
export async function loadStaffBook(staff: SessionPayload, assignmentId: string, studentId: string) {
  const assignment = await loadAssignment(assignmentId);
  if (!assignment || !assignment.isBook) return { error: "교재를 찾을 수 없어요", status: 404 } as const;
  if (!(await canAccessClass(staff, assignment.classId))) return { error: "담당 반이 아닙니다", status: 403 } as const;
  if (!isTarget(assignment.studentIds, studentId)) return { error: "이 교재를 받은 학생이 아니에요", status: 404 } as const;
  return { assignment } as const;
}

// 학생: 자기 교재인가(반에 있고 받은 학생)
export async function loadStudentBook(studentId: string, assignmentId: string) {
  const assignment = await loadAssignment(assignmentId);
  if (!assignment || !assignment.isBook || !assignment.active) return null;
  const enrolled = await prisma.enrollment.findFirst({ where: { studentId, classId: assignment.classId, status: "active" }, select: { id: true } });
  if (!enrolled || !isTarget(assignment.studentIds, studentId)) return null;
  return assignment;
}

// ─── 교재 주기 취소 ───

// 취소하면 지워질 것: 그 학생의 이 교재 채점 기록(채점된 문항 수)과 오답노트 개수
export async function cancelBookPreview(assignmentId: string, studentId: string) {
  const subs = await prisma.submission.findMany({ where: { assignmentId, studentId }, select: { id: true } });
  const subIds = subs.map((x) => x.id);
  if (!subIds.length) return { graded: 0, wrongNotes: 0 };
  const latest = await bookAnswers(assignmentId, studentId);
  const graded = latest.answers.filter((a) => stateOf(a) !== "none").length;
  const wrongNotes = await prisma.wrongNote.count({ where: { studentId, answer: { submissionId: { in: subIds } } } });
  return { graded, wrongNotes };
}

// 교재 주기 취소: 그 학생의 채점 기록·낸 답·오답노트(답에 딸려 함께 지워짐)·성취도 스냅샷을 지운다.
// 이 학생만 받은 교재면 교재 숙제(와 교재를 묶은 Assessment)까지 지운다. 교재(학습지) 자체는 남는다.
export async function cancelBook(staff: SessionPayload, assignmentId: string, studentId: string) {
  const r = await loadStaffBook(staff, assignmentId, studentId);
  if ("error" in r) return r;
  const asg = r.assignment;
  const before = await cancelBookPreview(assignmentId, studentId);
  const enr = await prisma.enrollment.findMany({ where: { classId: asg.classId, status: "active" }, select: { studentId: true } });
  const remaining = targetsWithout(asg.studentIds, enr.map((e) => e.studentId), studentId);
  const subIds = (await prisma.submission.findMany({ where: { assignmentId, studentId }, select: { id: true } })).map((x) => x.id);
  if (remaining.length === 0) {
    const allSubs = (await prisma.submission.findMany({ where: { assignmentId }, select: { id: true } })).map((x) => x.id);
    const shared = await prisma.assignment.count({ where: { assessmentId: asg.assessmentId, id: { not: assignmentId } } });
    await prisma.$transaction([
      prisma.achievementSnapshot.deleteMany({ where: { submissionId: { in: allSubs } } }),
      prisma.assignment.delete({ where: { id: assignmentId } }),
      ...(shared ? [] : [prisma.assessment.delete({ where: { id: asg.assessmentId } })]),
    ]);
  } else {
    await prisma.$transaction([
      prisma.achievementSnapshot.deleteMany({ where: { submissionId: { in: subIds } } }),
      prisma.submission.deleteMany({ where: { id: { in: subIds } } }),
      prisma.assignment.update({ where: { id: assignmentId }, data: { studentIds: JSON.stringify(remaining) } }),
    ]);
  }
  return { ok: true as const, ...before };
}

export async function bookAnswers(assignmentId: string, studentId: string) {
  return (await latestAnswers([assignmentId], studentId)).get(assignmentId) ?? { submissionId: null, answers: [] };
}

export async function studentBooks(studentId: string) {
  const classIds = (await prisma.enrollment.findMany({ where: { studentId, status: "active" }, select: { classId: true } })).map((e) => e.classId);
  return booksOfStudent(studentId, classIds);
}

// ─── 학생이 한 쪽 내기 ───

// 그 쪽에서 아직 채점되지 않은 문항만 채점한다(이미 O·X가 정해진 문항은 그대로 — 고치는 건 선생님만).
// 빈 답은 내지 않은 것으로 본다(나중에 다시 낼 수 있다).
export async function submitBookPage(assignment: AssignmentWithItems, studentId: string, page: number, answers: { itemId: string; selected: string }[]) {
  const metas = buildMetas(assignment);
  const items = (assignment.assessment.worksheet?.items ?? []).filter((it) => (it.page ?? 0) === page);
  if (!items.length) return { error: "이 쪽에 문제가 없어요", status: 404 } as const;
  const metaByRef = new Map(metas.map((m) => [m.refId, m]));
  const given = new Map(answers.filter((a) => typeof a?.itemId === "string" && typeof a?.selected === "string").map((a) => [a.itemId, a.selected.trim().slice(0, 200)]));

  let sub = await prisma.submission.findFirst({ where: { assignmentId: assignment.id, studentId }, orderBy: { startedAt: "desc" }, include: { answers: true } });
  const existing = new Map((sub?.answers ?? []).map((a) => [a.refId, a]));
  // 아직 아무 기록이 없는(또는 선생님이 채점을 지운) 문항만. 확인 대기(review)는 선생님이 정한다
  const todo = items.filter((it) => (given.get(it.id) ?? "") !== "" && stateOf(existing.get(it.id)) === "none");
  if (!todo.length) return { error: "낼 답이 없어요(이미 채점된 문제는 다시 낼 수 없어요)", status: 400 } as const;

  if (!sub) {
    const created = await prisma.submission.create({
      data: { studentId, assignmentId: assignment.id, submittedAt: new Date(), status: "grading", itemCount: metas.length, totalPoints: metas.reduce((s, m) => s + m.maxPoints, 0) },
    });
    sub = { ...created, answers: [] };
  }
  for (const it of todo) {
    const meta = metaByRef.get(it.id)!;
    const selected = given.get(it.id)!;
    const multi = meta.choice && choiceSet(meta.correct ?? "").length > 1;
    const choiceOk = multi ? sameChoices(selected, meta.correct ?? "") : isAnswerCorrect(selected, meta.correct);
    const grade = meta.choice ? (choiceOk ? "correct" : "wrong") : gradeFreeAnswer(selected, meta.correct);
    const isCorrect = grade === "correct";
    const needsReview = grade === "review";
    const data = { selected, isCorrect, points: isCorrect ? meta.maxPoints : 0, needsReview, feedback: needsReview ? "선생님 확인 필요" : null };
    const a = existing.get(it.id);
    const saved = a ? await prisma.answer.update({ where: { id: a.id }, data }) : await prisma.answer.create({ data: { ...data, submissionId: sub.id, refType: meta.refType, refId: it.id } });
    if (!isCorrect && !needsReview && !(await prisma.wrongNote.findUnique({ where: { answerId: saved.id } }))) {
      await prisma.wrongNote.create({ data: { studentId, answerId: saved.id } });
    }
  }
  await refreshMarkedSubmission(assignment, sub.id, studentId, sub.submittedAt);
  return { graded: todo.length } as const;
}

// ─── 오답학습지 ───

// 고른 쪽들에서 X인 문제(문제은행 문제)를 모아 학습지를 만들고 그 학생에게 숙제로 낸다.
export async function makeBookWrongSheet(staff: SessionPayload, assignment: AssignmentWithItems, studentId: string, pages: number[]) {
  const pageSet = new Set(pages);
  const items = (assignment.assessment.worksheet?.items ?? []).filter((it) => pageSet.has(it.page ?? 0));
  const { answers } = await bookAnswers(assignment.id, studentId);
  const byRef = new Map(answers.map((a) => [a.refId, a]));
  const wrong = bookPages(items)
    .flatMap((p) => p.items)
    .filter((it) => stateOf(byRef.get(it.id)) === "X" && it.mathProblemId);
  if (!wrong.length) return { error: "고른 쪽에 틀린 문제가 없어요", status: 400 } as const;
  if (wrong.length > 200) return { error: "한 학습지는 200문제까지예요. 쪽을 줄여 주세요.", status: 400 } as const;
  const student = await prisma.studentProfile.findUnique({ where: { id: studentId }, select: { grade: true } });
  const title = wrongSheetTitle(assignment.title, [...pageSet]);
  const made = await createBankWorksheet({
    title,
    grade: assignment.assessment.worksheet?.grade ?? student?.grade ?? null,
    category: "숙제",
    createdById: staff.sub,
    items: wrong.map((it) => ({ mathProblemId: it.mathProblemId!, answer: it.answer })),
  });
  if ("error" in made) return { error: made.error, status: 400 } as const;
  const assessment = await prisma.assessment.create({ data: { subject: "math", type: "worksheet", worksheetId: made.worksheet.id, title } });
  const asg = await prisma.assignment.create({
    data: { classId: assignment.classId, assessmentId: assessment.id, title, studentIds: JSON.stringify([studentId]) },
    select: { id: true },
  });
  await notifyStudentIds([studentId], { type: "new_assignment", title: "새 과제가 배정되었습니다", body: title });
  return { worksheetId: made.worksheet.id, assignmentId: asg.id, count: wrong.length, title } as const;
}
