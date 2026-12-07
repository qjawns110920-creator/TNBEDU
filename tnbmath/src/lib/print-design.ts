// 학습지 인쇄 디자인(순수 함수·목록). 화면 그리기는 components/print/* 에서 한다.
// - 디자인을 늘리려면 DESIGNS에 한 줄 더하고 components/print/design-css.ts에 그 디자인의 모양(.pd-<id>)을 더한다.
// - 색은 디자인과 따로 고른다(12가지). 로고는 색을 바꿔도 항상 학원 로고 색(진초록).

export const DESIGNS = [
  { id: "D", name: "교재형", desc: "큰 단원 번호, 옆면 견출지, 유형 표시와 ○△✕ 자기 체크 칸" },
  { id: "J", name: "라인형", desc: "속이 빈 큰 단원 번호, 가는 선 위주, 번호는 Q.01" },
  { id: "O", name: "상자형", desc: "머리말·문제를 둥근 색 테두리 상자에 담고, 번호는 No.1" },
] as const;
export type DesignId = (typeof DESIGNS)[number]["id"];
export const DEFAULT_DESIGN: DesignId = "D";

// c: 칠하는 색, t: 흰 종이 위 글씨 색(밝은 색은 더 진하게), on: 색 위 글씨 색
export interface PrintColor {
  id: string;
  name: string;
  c: string;
  t?: string;
  on?: string;
}
export const COLORS: PrintColor[] = [
  { id: "nv", name: "네이비", c: "#1d3577" },
  { id: "sk", name: "하늘", c: "#0b7fc1", t: "#086394" },
  { id: "tl", name: "청록", c: "#0e8a8a", t: "#0a6b6b" },
  { id: "em", name: "에메랄드", c: "#0f7a5c" },
  { id: "gr", name: "연두", c: "#5d9b1e", t: "#457515" },
  { id: "yl", name: "노랑", c: "#f5bf0f", t: "#8f6a00", on: "#1a1a1a" },
  { id: "or", name: "주황", c: "#f07b16", t: "#b85400" },
  { id: "rd", name: "다홍", c: "#d9481f" },
  { id: "pk", name: "분홍", c: "#d63a7a" },
  { id: "bg", name: "버건디", c: "#8e1b30" },
  { id: "pp", name: "보라", c: "#5b2bc4" },
  { id: "bk", name: "흑백", c: "#222222" },
];
export const DEFAULT_COLOR = "nv";

export function isDesign(v: unknown): v is DesignId {
  return DESIGNS.some((d) => d.id === v);
}
export function colorOf(id: string | null | undefined): PrintColor {
  return COLORS.find((c) => c.id === id) ?? COLORS.find((c) => c.id === DEFAULT_COLOR)!;
}

// 디자인이 쓰는 CSS 변수(종이 요소에 style로 붙인다)
export function colorVars(id: string | null | undefined): Record<string, string> {
  const c = colorOf(id);
  return {
    "--ac": c.c,
    "--act": c.t ?? c.c,
    "--on": c.on ?? "#fff",
    "--tint": `color-mix(in srgb, ${c.c} 13%, white)`,
    "--tint2": `color-mix(in srgb, ${c.c} 6%, white)`,
    "--tint3": `color-mix(in srgb, ${c.c} 28%, white)`,
  };
}

// 유형 이름은 괄호 속 설명을 빼고 짧게: "곱셈 공식 (합·차, 세제곱)" → "곱셈 공식"
export function shortTypeName(name: string | null | undefined): string {
  return (name ?? "").replace(/\s*[(（].*?[)）]\s*/g, " ").replace(/\s+/g, " ").trim();
}

export interface ItemUnit {
  courseName: string | null; // 공통수학1, 중1-1
  unitNo: number | null;
  unitName: string | null; // 다항식
}

export interface SheetUnit {
  badge: string; // 큰 단원 번호 칸: "01", 여러 단원이면 "종합"
  crumb: string; // "공통수학1 · Ⅰ. 다항식" 같은 머리 한 줄
  thumb: string; // 견출지 글자(짧게)
}

const ROMAN = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ", "Ⅷ", "Ⅸ", "Ⅹ"];

// 학습지 전체의 단원 요약: 문항의 절반 넘게가 같은 단원이면 그 단원, 아니면 '종합'
export function sheetUnit(items: ItemUnit[], grade: string | null): SheetUnit {
  const known = items.filter((i) => i.unitNo != null && i.unitName);
  const count = new Map<string, { n: number; it: ItemUnit }>();
  for (const it of known) {
    const k = `${it.courseName}|${it.unitNo}`;
    const cur = count.get(k);
    count.set(k, { n: (cur?.n ?? 0) + 1, it });
  }
  const top = [...count.values()].sort((a, b) => b.n - a.n)[0];
  const courses = [...new Set(known.map((i) => i.courseName).filter(Boolean))];
  if (top && top.n * 2 > items.length) {
    const { courseName, unitNo, unitName } = top.it;
    const roman = ROMAN[(unitNo ?? 1) - 1] ?? String(unitNo);
    return {
      badge: String(unitNo).padStart(2, "0"),
      crumb: [courseName, `${roman}. ${unitName}`].filter(Boolean).join(" · "),
      thumb: (unitName ?? "").slice(0, 7),
    };
  }
  const course = courses.length === 1 ? courses[0]! : grade ?? "";
  return { badge: "종합", crumb: course ? `${course} · 종합` : "종합", thumb: "종합" };
}
