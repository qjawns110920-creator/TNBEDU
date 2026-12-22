// 수업 준비 → 교재: 학생 없이 교재 한 권을 다루는 부분(서버 전용).
// 목록(받은 학생 수·해설강의 수), 한 권 보기, 이름 바꾸기·지우기·되살리기, 받은 학생과 진도.
import { prisma } from "@/lib/db";
import { findInBatches } from "@/lib/db-batch";
import type { SessionPayload } from "@/lib/auth";
import { classScopeWhere } from "@/lib/api-auth";
import { parseTargetIds } from "@/lib/assignment-targets";
import { latestAnswers, stateOf, buildItemsView } from "@/lib/textbook-server";
import { lecturesPerPage, pageProgress, trashBlockedReason } from "@/lib/textbook";

// 해설강의가 붙은 문제 전부(문제 id → 영상 id). 교재 문제 수천 개를 `id in`으로 묻지 않으려고
// 붙은 쪽(보통 훨씬 적다)을 통째로 받아 맞춰 본다(운영 DB는 한 번에 넘길 값 개수가 작다)
async function lecturedProblems(): Promise<Map<string, string>> {
  const rows = await prisma.mathProblem.findMany({ where: { lectureVideoId: { not: null } }, select: { id: true, lectureVideoId: true } });
  return new Map(rows.map((r) => [r.id, r.lectureVideoId!]));
}

const ITEM_SELECT = { id: true, number: true, page: true, section: true, label: true, answer: true, choicesCount: true, mathProblemId: true } as const;

// 교재 숙제(학생에게 준 것)들 → 받은 학생 id. 반 전체로 준 것(예전 방식)은 그 반의 지금 학생
async function bookAssignments(worksheetIds: string[], staff?: SessionPayload) {
  if (!worksheetIds.length) return [];
  const rows = await prisma.assignment.findMany({
    where: { isBook: true, assessment: { worksheetId: { in: worksheetIds } }, ...(staff ? { class: classScopeWhere(staff) } : {}) },
    select: { id: true, classId: true, studentIds: true, active: true, assessment: { select: { worksheetId: true } }, class: { select: { name: true } } },
  });
  const wholeClass = [...new Set(rows.filter((r) => !parseTargetIds(r.studentIds)).map((r) => r.classId))];
  const enroll = wholeClass.length
    ? await prisma.enrollment.findMany({ where: { classId: { in: wholeClass }, status: "active" }, select: { classId: true, studentId: true } })
    : [];
  return rows.map((r) => ({
    id: r.id,
    worksheetId: r.assessment.worksheetId!,
    classId: r.classId,
    className: r.class.name,
    active: r.active,
    studentIds: parseTargetIds(r.studentIds) ?? enroll.filter((e) => e.classId === r.classId).map((e) => e.studentId),
  }));
}

function studentCountOf(asgs: Awaited<ReturnType<typeof bookAssignments>>, worksheetId: string) {
  return new Set(asgs.filter((a) => a.worksheetId === worksheetId).flatMap((a) => a.studentIds)).size;
}

// 목록: 교재마다 문제 수·쪽 수·받은 학생 수(내 반 기준)·해설강의 붙은 문항 수. trash=true면 지운 교재
export async function libraryBooks(staff: SessionPayload, trash = false) {
  const books = await prisma.worksheet.findMany({
    where: { isBook: true, deletedAt: trash ? { not: null } : null },
    orderBy: trash ? { deletedAt: "desc" } : { createdAt: "desc" },
    select: { id: true, title: true, grade: true, source: true, itemCount: true, createdAt: true, deletedAt: true, items: { select: { page: true, mathProblemId: true } } },
  });
  const withLecture = await lecturedProblems();
  const asgs = await bookAssignments(books.map((b) => b.id), staff);
  return books.map((b) => ({
    id: b.id,
    title: b.title,
    grade: b.grade,
    source: b.source,
    itemCount: b.itemCount,
    pageCount: new Set(b.items.map((i) => i.page ?? 0)).size,
    studentCount: studentCountOf(asgs, b.id),
    lectureCount: b.items.filter((i) => i.mathProblemId && withLecture.has(i.mathProblemId)).length,
    createdAt: b.createdAt,
    deletedAt: b.deletedAt,
  }));
}

async function findBook(id: string) {
  return prisma.worksheet.findFirst({ where: { id, isBook: true }, select: { id: true, title: true, grade: true, source: true, itemCount: true, deletedAt: true } });
}

// 한 권 보기: 단원 → 쪽 → 문항(교재 번호·정답) + 쪽마다 해설강의 수
export async function libraryBook(id: string) {
  const book = await findBook(id);
  if (!book) return null;
  const items = await prisma.worksheetItem.findMany({ where: { worksheetId: id }, select: ITEM_SELECT, orderBy: { number: "asc" } });
  const { sections } = buildItemsView(items, []);
  const all = await lecturedProblems();
  const perPage = lecturesPerPage(sections.flatMap((s) => s.pages), (pid) => all.has(pid));
  const lectureCount = new Set(items.map((i) => i.mathProblemId).filter((pid): pid is string => !!pid && all.has(pid))).size;
  return {
    book,
    sections: sections.map((s) => ({
      title: s.title,
      pages: s.pages.map((p) => ({
        page: p.page,
        lectureCount: perPage[p.page] ?? 0,
        items: p.items.map((i) => ({ refId: i.refId, label: i.label, correct: i.correct, choicesCount: i.choicesCount, multi: i.multi, problemId: i.problemId })),
      })),
    })),
    lectureCount,
  };
}

// 문항 하나의 문제·해설(펼치기 버튼)
export async function libraryItemProblem(bookId: string, itemId: string) {
  const it = await prisma.worksheetItem.findFirst({ where: { id: itemId, worksheetId: bookId }, select: { mathProblemId: true } });
  if (!it?.mathProblemId) return null;
  return prisma.mathProblem.findUnique({
    where: { id: it.mathProblemId },
    select: { id: true, problemLatex: true, solution: true, typeCode: true, unit: true, difficulty: true, source: true, figureImageId: true, figureRedrawImageId: true, useFigureRedraw: true },
  });
}

export async function editBook(id: string, edit: { title?: string; grade?: string | null }) {
  const book = await findBook(id);
  if (!book) return { error: "교재를 찾을 수 없어요", status: 404 } as const;
  const updated = await prisma.worksheet.update({ where: { id }, data: edit, select: { id: true, title: true, grade: true } });
  // 학생에게 보이는 교재 이름(숙제 제목)도 같이 바꾼다
  if (edit.title) {
    await prisma.assignment.updateMany({ where: { isBook: true, assessment: { worksheetId: id } }, data: { title: edit.title } });
    await prisma.assessment.updateMany({ where: { worksheetId: id }, data: { title: edit.title } });
  }
  return { book: updated } as const;
}

// 지우기(휴지통, 30일 뒤 자동으로 사라짐). 학생에게 나간 교재는 막는다(모든 반 기준)
export async function trashBook(id: string) {
  const book = await findBook(id);
  if (!book) return { error: "교재를 찾을 수 없어요", status: 404 } as const;
  if (book.deletedAt) return { ok: true } as const;
  const reason = trashBlockedReason(studentCountOf(await bookAssignments([id]), id));
  if (reason) return { error: reason, status: 409 } as const;
  await prisma.worksheet.update({ where: { id }, data: { deletedAt: new Date() } });
  return { ok: true } as const;
}

export async function restoreBook(id: string) {
  const book = await findBook(id);
  if (!book) return { error: "교재를 찾을 수 없어요", status: 404 } as const;
  await prisma.worksheet.update({ where: { id }, data: { deletedAt: null } });
  return { ok: true } as const;
}

// 받은 학생과 진도(내 반 학생만). 누르면 학생별 학습 → 교재 탭으로 간다
export async function libraryBookStudents(staff: SessionPayload, id: string) {
  const book = await findBook(id);
  if (!book) return null;
  const asgs = (await bookAssignments([id], staff)).filter((a) => a.active);
  const itemIds = (await prisma.worksheetItem.findMany({ where: { worksheetId: id }, select: { id: true } })).map((i) => i.id);
  const pairs = asgs.flatMap((a) => a.studentIds.map((sid) => ({ sid, a })));
  const profiles = new Map(
    (
      await findInBatches(
        pairs.map((p) => p.sid),
        (chunk) => prisma.studentProfile.findMany({ where: { id: { in: chunk } }, select: { id: true, name: true, grade: true } })
      )
    ).map((p) => [p.id, p])
  );
  const out = [];
  for (const { sid, a } of pairs) {
    const latest = (await latestAnswers([a.id], sid)).get(a.id);
    const byRef = new Map((latest?.answers ?? []).map((x) => [x.refId, x]));
    const p = pageProgress(itemIds.map((iid) => stateOf(byRef.get(iid))));
    const prof = profiles.get(sid);
    if (!prof) continue;
    out.push({ studentId: sid, name: prof.name, grade: prof.grade, classId: a.classId, className: a.className, assignmentId: a.id, ...p });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name, "ko"));
}
