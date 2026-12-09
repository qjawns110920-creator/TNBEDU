// 책 한 권 만들기: 단원 목록 다루기 + 쪽 배치 계획(순수 함수). 화면 그리기는 app/books/[id]/print에서 한다.
//
// 쪽 규칙(영어 교재 틀과 같음, 양면 인쇄 기준):
// - 쪽 번호 = PDF 쪽 번호. 홀수 = 오른쪽 쪽, 짝수 = 왼쪽 쪽.
// - 1쪽 표지(오른쪽), 2쪽 목차(왼쪽).
// - 단원마다: 개념 쪽(Key Principle)은 오른쪽에서 시작 → Practice 간지는 오른쪽 → 문제는 왼쪽에서 시작.
//   자리가 안 맞으면 그 앞에 필기 쪽(NOTE)을 하나 넣어 맞춘다.
// - 문항 번호는 책 전체로 이어진다(2단원 첫 문제 = 1단원 문항 수 + 1).
// - 선생님용만 맨 뒤에 정답과 해설(새 쪽에서 시작, 자리 규칙 없음).

export interface BookTheme {
  worksheetId: string;
  title: string; // 단원 이름(비우면 학습지 이름)
  concept: string; // 개념 글(비우면 판서용 빈 쪽)
  conceptPages: number; // 개념 쪽 수(1~4)
}

export const MAX_THEMES = 30;
export const MAX_CONCEPT_PAGES = 4;
export const MAX_CONCEPT_CHARS = 4000;

function clampInt(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

// 저장된 JSON(또는 화면이 보낸 값)을 안전한 단원 목록으로. 모양이 이상한 줄은 버린다.
export function parseThemes(raw: unknown): BookTheme[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try {
      arr = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  const out: BookTheme[] = [];
  for (const t of arr) {
    if (!t || typeof t !== "object") continue;
    const o = t as Record<string, unknown>;
    if (typeof o.worksheetId !== "string" || !o.worksheetId) continue;
    out.push({
      worksheetId: o.worksheetId,
      title: typeof o.title === "string" ? o.title.trim().slice(0, 80) : "",
      concept: typeof o.concept === "string" ? o.concept.slice(0, MAX_CONCEPT_CHARS) : "",
      conceptPages: clampInt(o.conceptPages, 1, MAX_CONCEPT_PAGES, 1),
    });
    if (out.length >= MAX_THEMES) break;
  }
  return out;
}

export type BookPage =
  | { kind: "cover"; page: number }
  | { kind: "toc"; page: number }
  | { kind: "concept"; page: number; theme: number; part: number } // part: 개념 쪽 중 몇 번째(0부터)
  | { kind: "practice"; page: number; theme: number }
  | { kind: "problems"; page: number; theme: number; part: number } // part: 그 단원 문제 쪽 중 몇 번째(0부터)
  | { kind: "note"; page: number } // 자리 맞추기용 필기 쪽
  | { kind: "answers"; page: number; part: number };

export interface ThemeSize {
  conceptPages: number;
  problemPages: number;
}

export interface TocEntry {
  theme: number;
  conceptPage: number;
  practicePage: number;
  problemPage: number;
  firstNumber: number;
  lastNumber: number;
}

export interface BookPlan {
  pages: BookPage[];
  toc: TocEntry[];
}

export const isRightPage = (page: number) => page % 2 === 1;

// themes: 단원마다 개념 쪽 수·문제 쪽 수, counts: 단원마다 문항 수, answerPages: 정답과 해설 쪽 수(학생용은 0)
export function planBook(themes: ThemeSize[], counts: number[], answerPages = 0): BookPlan {
  const pages: BookPage[] = [];
  const next = () => pages.length + 1;
  const toRight = () => {
    if (!isRightPage(next())) pages.push({ kind: "note", page: next() });
  };
  const toLeft = () => {
    if (isRightPage(next())) pages.push({ kind: "note", page: next() });
  };

  pages.push({ kind: "cover", page: 1 });
  pages.push({ kind: "toc", page: 2 });
  const toc: TocEntry[] = [];
  let num = 1;
  themes.forEach((t, theme) => {
    toRight();
    const conceptPage = next();
    for (let part = 0; part < Math.max(1, t.conceptPages); part++) pages.push({ kind: "concept", page: next(), theme, part });
    toRight();
    const practicePage = next();
    pages.push({ kind: "practice", page: next(), theme });
    toLeft();
    const problemPage = next();
    for (let part = 0; part < Math.max(1, t.problemPages); part++) pages.push({ kind: "problems", page: next(), theme, part });
    const n = counts[theme] ?? 0;
    toc.push({ theme, conceptPage, practicePage, problemPage, firstNumber: num, lastNumber: num + n - 1 });
    num += n;
  });
  for (let part = 0; part < answerPages; part++) pages.push({ kind: "answers", page: next(), part });
  return { pages, toc };
}

// 단원마다 첫 문항 번호(책 전체로 이어짐)
export function numberStarts(counts: number[]): number[] {
  const out: number[] = [];
  let n = 1;
  for (const c of counts) {
    out.push(n);
    n += c;
  }
  return out;
}

// 개념 글 한 줄 → 모양(간단한 표시만: "# 큰 제목", "## 작은 제목", "- 점 목록", "1. 번호 목록", 빈 줄)
export type ConceptLine =
  | { kind: "h1" | "h2" | "p"; text: string }
  | { kind: "li"; text: string; marker: string }
  | { kind: "gap" };

export function conceptLines(text: string): ConceptLine[] {
  return text.split(/\r?\n/).map((raw): ConceptLine => {
    const line = raw.trimEnd();
    if (!line.trim()) return { kind: "gap" };
    let m = line.match(/^##\s+(.*)$/);
    if (m) return { kind: "h2", text: m[1] };
    m = line.match(/^#\s+(.*)$/);
    if (m) return { kind: "h1", text: m[1] };
    m = line.match(/^\s*[-•]\s+(.*)$/);
    if (m) return { kind: "li", text: m[1], marker: "•" };
    m = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (m) return { kind: "li", text: m[2], marker: `${m[1]}.` };
    return { kind: "p", text: line };
  });
}
