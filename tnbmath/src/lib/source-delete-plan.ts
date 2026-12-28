// 출처로 한꺼번에 지우기 — 순수 로직(무엇을 지우고, 무엇 때문에 막는지).
// 잘못 넣은 문제 묶음(예: 'LOGIN 대수')을 문제·그 출처로 만든 교재·그 문제만 쓰는 그림까지 함께 지운다.
// 학생에게 준 교재, 선생님이 그 문제로 만든 다른 학습지, 그 교재로 만든 책, 입학테스트가 있으면 지우지 않는다.

export interface WorksheetInfo {
  id: string;
  title: string;
  isBook: boolean;
  source: string | null;
  deletedAt: Date | string | null;
  problemIds: (string | null)[]; // 문항마다 원본 문제 id
}

// 그 출처로 만든 교재(문항이 모두 이 출처 문제) → 함께 지움 / 나머지 → 막음
export function splitWorksheets(source: string, problemIds: Set<string>, worksheets: WorksheetInfo[]) {
  const own: WorksheetInfo[] = [];
  const others: WorksheetInfo[] = [];
  for (const w of worksheets) {
    const mine = w.isBook && w.source === source && w.problemIds.every((id) => id !== null && problemIds.has(id));
    (mine ? own : others).push(w);
  }
  return { own, others };
}

export interface BlockInput {
  others: { title: string }[]; // 이 문제를 쓰는 다른 학습지·교재
  givenBooks: { title: string; count: number }[]; // 학생에게 준(숙제로 연결된) 교재
  printBooks: { title: string }[]; // 이 교재로 만든 책
  placements: { title: string }[]; // 이 교재로 만든 입학테스트
}

export function blockersOf(b: BlockInput): string[] {
  const out: string[] = [];
  const names = (xs: { title: string }[]) => xs.slice(0, 5).map((x) => `'${x.title}'`).join(", ") + (xs.length > 5 ? ` 외 ${xs.length - 5}개` : "");
  if (b.givenBooks.length)
    out.push(`학생에게 준 교재가 있어요: ${b.givenBooks.map((g) => `'${g.title}'(${g.count}번 줌)`).join(", ")}. 학생 기록이 이 문제를 써서 지울 수 없어요.`);
  if (b.others.length) out.push(`이 문제로 만든 다른 학습지가 있어요: ${names(b.others)}. 그 학습지에서 문제를 빼거나 학습지를 지운 뒤 하세요.`);
  if (b.printBooks.length) out.push(`이 교재로 만든 책이 있어요: ${names(b.printBooks)}. 책에서 이 교재를 뺀 뒤 하세요.`);
  if (b.placements.length) out.push(`이 교재로 만든 입학테스트가 있어요: ${names(b.placements)}.`);
  return out;
}

export interface ProblemImages {
  id: string;
  cropImageId: string | null;
  figureImageId: string | null;
  figureRedrawImageId: string | null;
}

// 지울 문제가 쓰는 그림 중, 남는 문제가 쓰지 않는 것만
export function imagesToDelete(problems: ProblemImages[], keptRefs: Set<string>): string[] {
  const ids = new Set<string>();
  for (const p of problems) for (const id of [p.cropImageId, p.figureImageId, p.figureRedrawImageId]) if (id && !keptRefs.has(id)) ids.add(id);
  return [...ids];
}

// 설계도 JSON 안의 그림 id(변형 문제가 원본 설계도를 복사해 쓸 수 있다)
export function specImageId(figureSpec: string | null): string | null {
  if (!figureSpec) return null;
  try {
    const v = JSON.parse(figureSpec) as { imageId?: unknown };
    return typeof v.imageId === "string" ? v.imageId : null;
  } catch {
    return null;
  }
}

// 확인 글자: 출처 이름을 그대로(앞뒤 빈칸 무시)
export function confirmMatches(source: string, typed: string): boolean {
  return typed.trim() === source.trim() && source.trim().length > 0;
}
