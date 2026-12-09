// 원본 그림 설계도(원장님 결정 2026-12-09: "원본 설계도 먼저 → 숫자만 고치기", "비율 비슷하게")
// 1) 원본 그림을 설계도(JSON)로 한 번 바꾸고, 그린 그림을 원본과 나란히 AI에게 보여 한 번 고친 뒤 문제에 저장한다.
// 2) 변형은 이 설계도를 복사해 숫자·좌표만 고친다 → 점 이름·배치·표시가 원본 그대로 남는다.
// 3) 변형 설계도가 원본과 구조(점 이름·그릴 것 종류)가 다르면 빼고, 길이 비율이 많이 달라지면 알려 준다.
import { FIGURE_SPEC_GUIDE, parseFigureSpec, renderFigure, type FigureSpec } from "@/lib/figure-spec";
import { sanitizeSvg } from "@/lib/figure-svg";

// 설계도 → 그림(SVG). 못 그리면 이유
export function figureFromSpec(raw: unknown): { spec: FigureSpec; svg: string } | { error: string } {
  const parsed = parseFigureSpec(raw);
  if ("error" in parsed) return parsed;
  let svg: string | null = null;
  try {
    svg = sanitizeSvg(renderFigure(parsed.spec));
  } catch {
    svg = null;
  }
  if (!svg) return { error: "설계도로 그림을 그리지 못했어요" };
  // 입체는 AI가 쓴 3D 설계도를 그대로 둔다(평면으로 바꾼 설계도에는 앱만 쓰는 곡선이 있어 다시 읽으면 빠진다)
  const keep = (raw as { kind?: unknown })?.kind === "solid" ? (raw as FigureSpec) : parsed.spec;
  return { spec: keep, svg };
}

// ───────── 저장(MathProblem.figureSpec 칸, JSON 글자) ─────────
// imageId: 이 설계도를 만든 원본 그림. 선생님이 그림을 바꾸면 맞지 않으니 새로 만든다.
// checked: ok(원본과 같다고 확인) · fixed(다른 점을 한 번 고침) · unchecked(확인 못 함)
export type OriginChecked = "ok" | "fixed" | "unchecked";
export interface StoredOriginSpec {
  imageId: string;
  spec: unknown;
  checked: OriginChecked;
  note?: string;
}

export function storedSpecText(s: StoredOriginSpec): string {
  return JSON.stringify(s);
}

export function readStoredSpec(text: string | null | undefined, figureImageId: string | null | undefined): (StoredOriginSpec & { svg: string }) | null {
  if (!text || !figureImageId) return null;
  let o: StoredOriginSpec;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (!o || o.imageId !== figureImageId) return null;
  const fig = figureFromSpec(o.spec);
  if ("error" in fig) return null;
  const checked: OriginChecked = o.checked === "ok" || o.checked === "fixed" ? o.checked : "unchecked";
  return { imageId: o.imageId, spec: fig.spec, checked, note: typeof o.note === "string" ? o.note : undefined, svg: fig.svg };
}

// ───────── AI에게 묻는 글 ─────────
export function buildOriginSpecPrompt(problemLatex: string, feedback = ""): string {
  return `이 이미지는 한국 고등학교 수학 문제에 딸린 그림입니다. 이 그림을 그대로 다시 그릴 수 있게 "설계도"로 옮겨 적으세요.
이 설계도는 나중에 숫자만 바꾼 변형 문제의 그림을 만드는 바탕이 되므로, 원본과 최대한 똑같아야 합니다.
- 점 이름은 그림에 적힌 그대로 쓴다(G′, A′처럼 ′가 붙은 이름도 그대로).
- 그림에 보이는 선·점·글자·길이 표시·각 표시·점선(숨은 선)을 빠짐없이 옮기고, 그림에 없는 것은 더하지 않는다.
- 길이·좌표는 그림에 적힌 숫자에 맞추고, 숫자가 없는 곳은 그림에서 눈으로 잰 비율대로 둔다.
- 가장자리에 잘려 들어온 문제 글·선지는 그림이 아니므로 무시한다.
참고용 문제 본문:
${problemLatex.slice(0, 2000)}

${FIGURE_SPEC_GUIDE}${feedback ? `\n\n[다시 적기] 앞서 적은 설계도에 문제가 있었어요: ${feedback}` : ""}`;
}

export function buildOriginCheckPrompt(spec: unknown): string {
  return `[원본 그림]은 수학 문제의 그림이고, [다시 그린 그림]은 아래 설계도로 프로그램이 그린 것입니다.
두 그림이 같은지 비교하세요: 점 이름과 위치, 선의 연결, 길이·각 표시와 숫자, 점선(숨은 선), 전체 모양·비율.
- 같으면 ok를 true로 한다(선 굵기·글꼴·크기 차이는 무시).
- 다르면 ok를 false, note에 무엇이 다른지 한 줄, figure에 고친 설계도 전체를 적는다(같은 작성법).

[설계도]
${JSON.stringify(spec).slice(0, 12000)}

${FIGURE_SPEC_GUIDE}

반드시 아래 JSON만 출력:
\`\`\`json
{"ok":true,"note":"","figure":null}
\`\`\``;
}

export function parseOriginCheck(raw: unknown): { ok: boolean; note: string; figure: unknown } {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { ok: o.ok === true, note: typeof o.note === "string" ? o.note.trim().slice(0, 200) : "", figure: o.figure ?? null };
}

// ───────── 변형 설계도 검사 ─────────
type AnySpec = Record<string, unknown>;
const pointNames = (s: AnySpec) => {
  const p = (s.kind === "solid" ? s.points3 : s.points) as Record<string, unknown> | undefined;
  return p && typeof p === "object" ? Object.keys(p).sort() : [];
};
const itemTypes = (s: AnySpec) => (Array.isArray(s.items) ? (s.items as { type?: unknown }[]).map((it) => String(it?.type ?? "")).sort() : []);

// 원본과 구조가 다르면 이유(같으면 null). 숫자·좌표·글자 내용은 달라도 된다.
export function figureShapeIssue(original: unknown, next: unknown): string | null {
  const a = (original ?? {}) as AnySpec;
  const b = (next ?? {}) as AnySpec;
  const kindOf = (s: AnySpec) => (s.kind === "solid" || s.kind === "table" || s.kind === "geometry" ? s.kind : "graph");
  if (kindOf(a) !== kindOf(b)) return "그림 종류가 원본과 달라요";
  if (kindOf(a) === "table") {
    const rows = (s: AnySpec) => ((s.table as { rows?: unknown[][] } | undefined)?.rows ?? []).map((r) => (Array.isArray(r) ? r.length : 0)).join(",");
    return rows(a) === rows(b) ? null : "표의 칸 수가 원본과 달라요";
  }
  const pa = pointNames(a);
  const pb = pointNames(b);
  const missing = pa.filter((n) => !pb.includes(n));
  const extra = pb.filter((n) => !pa.includes(n));
  if (missing.length || extra.length)
    return `점 이름이 원본과 달라요(${[missing.length ? `빠짐 ${missing.join(",")}` : "", extra.length ? `새로 생김 ${extra.join(",")}` : ""].filter(Boolean).join(" · ")})`;
  if (itemTypes(a).join(",") !== itemTypes(b).join(",")) return "그린 것(선·표시·글자)의 종류나 개수가 원본과 달라요";
  return null;
}

// 점 사이 거리 비율이 원본에서 가장 많이 바뀐 정도(0.3 = 30%). 점이 2개 미만이면 0.
// 모든 거리를 가장 긴 거리로 나눠 크기(배율)는 빼고 모양만 비교한다.
export function figureRatioDrift(original: unknown, next: unknown): number {
  const pts = (s: AnySpec) => {
    const p = (s?.kind === "solid" ? s.points3 : s?.points) as Record<string, unknown> | undefined;
    const out: Record<string, number[]> = {};
    if (p && typeof p === "object")
      for (const [k, v] of Object.entries(p)) if (Array.isArray(v) && v.every((x) => typeof x === "number" && Number.isFinite(x))) out[k] = v as number[];
    return out;
  };
  const a = pts((original ?? {}) as AnySpec);
  const b = pts((next ?? {}) as AnySpec);
  const names = Object.keys(a).filter((k) => b[k] && b[k].length === a[k].length);
  if (names.length < 2) return 0;
  const dist = (p: Record<string, number[]>, x: string, y: string) => Math.hypot(...p[x].map((v, i) => v - p[y][i]));
  const pairs: [string, string][] = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) pairs.push([names[i], names[j]]);
  const ma = Math.max(...pairs.map(([x, y]) => dist(a, x, y)));
  const mb = Math.max(...pairs.map(([x, y]) => dist(b, x, y)));
  if (!(ma > 0) || !(mb > 0)) return 0;
  let worst = 0;
  for (const [x, y] of pairs) {
    const ra = dist(a, x, y) / ma;
    const rb = dist(b, x, y) / mb;
    if (ra < 0.05) continue; // 거의 붙은 두 점(같은 자리 표시 등)은 비율이 크게 흔들려 빼고 본다
    worst = Math.max(worst, Math.abs(rb - ra) / ra);
  }
  return worst;
}

export const RATIO_LIMIT = 0.3; // 원장님 결정: 길이 비율은 원본의 ±30% 안

// ───────── 만들기·검사 순서(AI는 밖에서 넣어 준다 — 테스트에서 가짜로 바꾸기 쉽게) ─────────
export interface OriginImage {
  base64: string;
  mediaType: "image/png" | "image/jpeg" | "image/webp";
}
export interface OriginAi {
  spec(prompt: string, image: OriginImage): Promise<unknown>; // 원본 그림 → 설계도 JSON
  check(prompt: string, original: OriginImage, render: OriginImage): Promise<unknown>; // 원본·다시 그린 그림 비교
}

const specOf = (raw: unknown) => (raw && typeof raw === "object" && "figure" in raw && !("kind" in raw) ? (raw as { figure: unknown }).figure : raw);

// 1) 원본 그림 → 설계도. 못 그리면 이유를 알려 주고 한 번 더.
export async function makeOriginSpec(problemLatex: string, image: OriginImage, ai: OriginAi): Promise<{ spec: unknown; svg: string }> {
  let feedback = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const fig = figureFromSpec(specOf(await ai.spec(buildOriginSpecPrompt(problemLatex, feedback), image)));
    if (!("error" in fig)) return fig;
    feedback = fig.error;
  }
  throw new Error(`원본 그림을 설계도로 옮기지 못했어요(${feedback}). 이 그림은 변형 그림을 만들기 어려워요.`);
}

// 2) 다시 그린 그림(브라우저가 PNG로 바꿔 보냄)을 원본과 비교. 다르면 AI가 고친 설계도로 한 번 바꾼다.
export async function checkOriginSpec(
  spec: unknown,
  original: OriginImage,
  render: OriginImage,
  ai: OriginAi
): Promise<{ spec: unknown; svg: string; checked: OriginChecked; note?: string }> {
  const base = figureFromSpec(spec);
  if ("error" in base) throw new Error(`설계도를 읽지 못했어요(${base.error}).`);
  let r: ReturnType<typeof parseOriginCheck>;
  try {
    r = parseOriginCheck(await ai.check(buildOriginCheckPrompt(base.spec), original, render));
  } catch {
    return { ...base, checked: "unchecked", note: "원본과 비교하지 못했어요." };
  }
  if (r.ok) return { ...base, checked: "ok" };
  const fixed = r.figure ? figureFromSpec(specOf(r.figure)) : null;
  if (fixed && !("error" in fixed)) return { ...fixed, checked: "fixed", note: r.note || undefined };
  return { ...base, checked: "unchecked", note: r.note || "원본과 다른 점이 있어요." };
}
