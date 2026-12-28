// 교재(쪽마다 채점하는 교재 한 권) — 순수 계산. DB는 src/lib/textbook-server.ts에서 다룬다.
//
// 교재 = isBook인 학습지(Worksheet). 문항마다 쪽(page)·단원(section)·교재 속 이름(label)이 붙는다.
// 학생에게 교재를 주면 isBook인 숙제(Assignment)가 하나 생기고, 채점 기록(Submission) 하나에
// 쪽마다 조금씩 답·O·X가 쌓인다(모든 문항을 채점해야 status "graded").

export interface BookItemLite {
  id: string;
  number: number; // 교재 안 순서(1부터)
  page: number | null;
  section: string | null;
  label: string | null;
}

export interface BookPage<T extends BookItemLite = BookItemLite> {
  page: number; // 쪽 번호(쪽이 없는 문항은 0)
  section: string;
  items: T[];
}

export interface BookSection<T extends BookItemLite = BookItemLite> {
  title: string;
  pages: BookPage<T>[];
}

export const NO_SECTION = "기타";

// 문항 이름: 교재에 적힌 이름이 있으면 그것, 없으면 "n번"
export function itemLabel(it: { label: string | null; number: number }): string {
  return it.label?.trim() || `${it.number}번`;
}

// 문항들을 쪽으로 묶고, 쪽을 단원으로 묶는다(쪽 번호 순서, 쪽 안은 교재 순서).
// 한 쪽의 단원은 그 쪽 첫 문항의 단원. 단원이 바뀌었다가 다시 나오면 따로 묶는다(교재 순서 그대로).
export function bookSections<T extends BookItemLite>(items: T[]): BookSection<T>[] {
  const byPage = new Map<number, T[]>();
  for (const it of [...items].sort((a, b) => a.number - b.number)) {
    const p = it.page ?? 0;
    byPage.set(p, [...(byPage.get(p) ?? []), it]);
  }
  const pages: BookPage<T>[] = [...byPage]
    .sort(([a], [b]) => (a === 0 ? 1 : b === 0 ? -1 : a - b)) // 쪽 없는 문항은 맨 뒤
    .map(([page, list]) => ({ page, section: list[0].section?.trim() || NO_SECTION, items: list }));
  const out: BookSection<T>[] = [];
  for (const p of pages) {
    const last = out[out.length - 1];
    if (last && last.title === p.section) last.pages.push(p);
    else out.push({ title: p.section, pages: [p] });
  }
  return out;
}

export function bookPages<T extends BookItemLite>(items: T[]): BookPage<T>[] {
  return bookSections(items).flatMap((s) => s.pages);
}

export function pageLabel(page: number): string {
  return page > 0 ? `${page}P` : "쪽 없음";
}

export type ItemState = "none" | "O" | "X" | "review";

export interface PageProgress {
  total: number;
  marked: number; // O 또는 X로 정해진 문항
  wrong: number;
  review: number; // 학생이 냈는데 선생님 확인을 기다리는 문항
  complete: boolean;
}

export function pageProgress(states: ItemState[]): PageProgress {
  let marked = 0;
  let wrong = 0;
  let review = 0;
  for (const s of states) {
    if (s === "O" || s === "X") marked++;
    if (s === "X") wrong++;
    if (s === "review") review++;
  }
  return { total: states.length, marked, wrong, review, complete: states.length > 0 && marked === states.length };
}

// 목록에 보일 진도 글자
export function progressText(p: PageProgress): string {
  if (p.complete) return "완료됨";
  if (p.marked === 0 && p.review === 0) return "";
  return `${p.marked}/${p.total}`;
}

// ─── 문제은행 문제 → 교재 문항 ───

export interface BookSourceProblem {
  id: string;
  sourcePage: number | null;
  number: number | null;
  label?: string | null; // 교재에 적힌 문항 이름
  unit: string | null;
  answer: string | null;
  createdAt?: Date | string;
}

export interface BookPlan {
  items: { mathProblemId: string; page: number; section: string | null; label: string | null; answer: string }[];
  noPage: number; // 쪽 번호가 없어 뺀 문제 수
  noAnswer: number; // 정답이 없어 뺀 문제 수
}

// 쪽 → 문항 번호 → 올린 순서로 정렬. 쪽이나 정답이 없는 문제는 뺀다(채점할 수 없거나 자리를 모름).
export function planBook(problems: BookSourceProblem[]): BookPlan {
  let noPage = 0;
  let noAnswer = 0;
  const kept: (BookSourceProblem & { sourcePage: number; answer: string })[] = [];
  for (const p of problems) {
    if (!p.sourcePage || p.sourcePage < 1) {
      noPage++;
      continue;
    }
    if (!p.answer?.trim()) {
      noAnswer++;
      continue;
    }
    kept.push({ ...p, sourcePage: p.sourcePage, answer: p.answer.trim() });
  }
  const t = (d: Date | string | undefined) => (d ? new Date(d).getTime() : 0);
  kept.sort((a, b) => a.sourcePage - b.sourcePage || (a.number ?? 1e9) - (b.number ?? 1e9) || t(a.createdAt) - t(b.createdAt));
  return {
    items: kept.map((p) => ({
      mathProblemId: p.id,
      page: p.sourcePage,
      section: p.unit?.trim() || null,
      label: p.label?.trim() || (p.number ? `${p.number}번` : null),
      answer: p.answer,
    })),
    noPage,
    noAnswer,
  };
}

// 오답학습지 제목: "LOGIN 중학수학3-1 오답 (12~15P)"
export function wrongSheetTitle(bookTitle: string, pages: number[]): string {
  const ps = [...new Set(pages)].filter((p) => p > 0).sort((a, b) => a - b);
  const range = ps.length === 0 ? "" : ps.length === 1 ? ` (${ps[0]}P)` : ` (${ps[0]}~${ps[ps.length - 1]}P)`;
  return `${bookTitle} 오답${range}`.slice(0, 120);
}

// ─── 수업 준비 → 교재(학생 없이 교재 한 권 다루기) ───

// 이름·학년 고치기 입력 검사. 보낸 것만 바꾼다(학년은 빈 칸이면 지우기)
export function parseBookEdit(body: unknown): { title?: string; grade?: string | null } | { error: string } {
  if (!body || typeof body !== "object") return { error: "고칠 내용이 없어요" };
  const b = body as Record<string, unknown>;
  const out: { title?: string; grade?: string | null } = {};
  if ("title" in b) {
    if (typeof b.title !== "string" || !b.title.trim()) return { error: "교재 이름을 적어 주세요" };
    out.title = b.title.trim().slice(0, 120);
  }
  if ("grade" in b) {
    if (b.grade !== null && typeof b.grade !== "string") return { error: "학년이 올바르지 않아요" };
    const g = typeof b.grade === "string" ? b.grade.trim().slice(0, 20) : "";
    out.grade = g || null;
  }
  if (!Object.keys(out).length) return { error: "고칠 내용이 없어요" };
  return out;
}

// 학생에게 나간 교재는 지우지 않는다(그 학생의 채점 기록이 이 교재 문항을 쓴다)
export function trashBlockedReason(studentCount: number): string | null {
  return studentCount > 0 ? `${studentCount}명에게 나간 교재라 지울 수 없어요. 학생들의 채점 기록이 이 교재를 써요.` : null;
}

// 쪽마다 해설강의가 붙은 문항 수(쪽 목록의 ●)
export function lecturesPerPage(pages: { page: number; items: { problemId: string | null }[] }[], hasLecture: (problemId: string) => boolean): Record<number, number> {
  const out: Record<number, number> = {};
  for (const p of pages) out[p.page] = p.items.filter((i) => i.problemId && hasLecture(i.problemId)).length;
  return out;
}

// 교재 주기 취소 확인 문장: 지워질 채점 기록·오답노트 개수를 알려 준다(되돌릴 수 없음)
export function cancelBookMessage(bookTitle: string, studentName: string, graded: number, wrongNotes: number): string {
  const head = `'${bookTitle}'을(를) ${studentName} 학생에게서 빼요.`;
  if (graded === 0 && wrongNotes === 0) return `${head}\n아직 채점한 문제가 없어요.`;
  const parts = [`채점한 ${graded}문항과 낸 답`];
  if (wrongNotes > 0) parts.push(`이 교재의 오답노트 ${wrongNotes}개`);
  return `${head}\n${parts.join(", ")}가 함께 지워지고 되돌릴 수 없어요.`;
}
