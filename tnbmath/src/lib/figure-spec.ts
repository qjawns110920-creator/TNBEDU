// 그림 설계도(FigureSpec) → 교재 모양 SVG.
// AI는 "무엇을 그릴지"(축 범위, 함수식, 점 좌표, 선분, 이름)만 정하고, 실제 좌표 계산·선 굵기·화살표·글꼴은
// 여기서 정한다. 그래서 곡선은 식대로 정확하고, 모든 그림이 같은 모양(선·글자·화살표)이 된다.
// 설계도는 AI가 만든 것이라 믿지 않는다: parseFigureSpec이 허용한 모양·범위만 남기고, 결과 SVG도 sanitizeSvg를 다시 거친다.
import { compileExpr } from "./figure-expr";
import { compileSolid } from "./figure-solid";

export type Pt = [number, number];
type PtRef = Pt | string; // 좌표 또는 points에 정의한 이름("A")
type LabelPos = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "c";

export type FigureItem =
  | { type: "function"; expr: string; domain?: [number, number]; dashed?: boolean; label?: string; labelAt?: number; ends?: ["open" | "closed" | "none", "open" | "closed" | "none"] }
  | { type: "point"; at: PtRef; label?: string; pos?: LabelPos; dot?: "filled" | "open" | "none"; guides?: boolean }
  | { type: "segment"; from: PtRef; to: PtRef; dashed?: boolean; arrow?: boolean }
  | { type: "line"; through: [PtRef, PtRef]; dashed?: boolean; label?: string }
  | { type: "polygon"; points: PtRef[]; fill?: boolean; dashed?: boolean }
  | { type: "circle"; center: PtRef; r: number; dashed?: boolean; fill?: boolean }
  | { type: "arc"; center: PtRef; r: number; start: number; end: number; dashed?: boolean }
  | { type: "angle"; vertex: PtRef; from: PtRef; to: PtRef; label?: string; right?: boolean }
  | { type: "mark"; from: PtRef; to: PtRef; count?: number }
  | { type: "shade"; points?: PtRef[]; upper?: string; lower?: string; from?: number; to?: number }
  | { type: "text"; at: PtRef; text: string; pos?: LabelPos }
  | { type: "curve"; points: Pt[]; dashed?: boolean }; // 앱이 만든 곡선(입체의 타원 테두리 등). AI가 직접 쓰지는 않는다

export interface FigureSpec {
  kind: "graph" | "geometry" | "table";
  view?: { xmin: number; xmax: number; ymin: number; ymax: number };
  aspect?: number; // 세로/가로(원본 그림 비율). 없으면 좌표 비율 그대로
  axes?: { x?: boolean; y?: boolean; xLabel?: string; yLabel?: string; origin?: boolean; xTicks?: { v: number; label?: string }[]; yTicks?: { v: number; label?: string }[] };
  points?: Record<string, Pt>;
  items?: FigureItem[];
  table?: { rows: string[][]; header?: boolean };
}

// ── 모양(교재 기준) ──
const W = 440; // 그림 가로(px). 인쇄하면 70~85mm로 줄어든다 → 글자 16.5px ≒ 9pt
const M = 30; // 바깥 여백
const LINE = 1.6;
const AXIS = 1.1;
const THIN = 1;
const DASH = "4 3";
const FS = 16.5; // 글자 크기
const SERIF = "Times New Roman, serif";
const GRAY = "#d9d9d9";

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (v: number) => Math.round(v * 100) / 100;

// ── 설계도 읽기(AI 답 → 안전한 설계도). 못 쓰면 이유와 함께 null ──
export function parseFigureSpec(raw: unknown): { spec: FigureSpec } | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "설계도가 비었어요" };
  const o = raw as Record<string, unknown>;
  if (o.kind === "solid") return compileSolid(o); // 입체: 3D 좌표 → 평면 설계도(figure-solid.ts)
  if (o.kind === "unsupported") return { error: `그릴 수 없는 그림이에요${typeof o.reason === "string" && o.reason.trim() ? `: ${o.reason.trim().slice(0, 80)}` : ""}` };
  const kind = o.kind === "table" || o.kind === "geometry" ? o.kind : "graph";
  if (kind === "table") {
    const t = o.table as { rows?: unknown; header?: unknown } | undefined;
    const rows = Array.isArray(t?.rows) ? t!.rows.filter(Array.isArray).map((r) => (r as unknown[]).slice(0, 12).map((c) => String(c ?? "").slice(0, 40))) : [];
    if (!rows.length || rows.length > 20) return { error: "표 칸이 없어요" };
    return { spec: { kind, table: { rows, header: t?.header !== false } } };
  }
  const v = o.view as Record<string, unknown> | undefined;
  if (!v || !num(v.xmin) || !num(v.xmax) || !num(v.ymin) || !num(v.ymax) || v.xmax <= v.xmin || v.ymax <= v.ymin)
    return { error: "좌표 범위(view)가 잘못됐어요" };
  const view = { xmin: v.xmin, xmax: v.xmax, ymin: v.ymin, ymax: v.ymax };
  const points: Record<string, Pt> = {};
  if (o.points && typeof o.points === "object")
    for (const [k, p] of Object.entries(o.points as Record<string, unknown>))
      if (/^[A-Za-z][A-Za-z0-9_'′″]{0,5}$/.test(k) && Array.isArray(p) && num(p[0]) && num(p[1])) points[k] = [p[0], p[1]];
  const items = (Array.isArray(o.items) ? o.items : []).slice(0, 80) as FigureItem[];
  for (const it of items) {
    if (it?.type === "function" && !compileExpr(String(it.expr ?? ""))) return { error: `함수식을 읽지 못했어요: ${String(it.expr).slice(0, 40)}` };
    if (it?.type === "shade" && ((it.upper && !compileExpr(it.upper)) || (it.lower && !compileExpr(it.lower)))) return { error: "색칠 영역 식을 읽지 못했어요" };
  }
  const known = new Set(["function", "point", "segment", "line", "polygon", "circle", "arc", "angle", "mark", "shade", "text"]);
  const good = items.filter((it) => it && known.has(it.type));
  if (!good.length) return { error: "그릴 것이 없어요" };
  const a = o.axes as FigureSpec["axes"] | undefined;
  const ticks = (t: unknown) => (Array.isArray(t) ? t.filter((k) => k && num(k.v)).slice(0, 30).map((k) => ({ v: k.v as number, label: k.label == null ? undefined : String(k.label).slice(0, 12) })) : undefined);
  const axes = a && typeof a === "object" ? { ...a, xTicks: ticks(a.xTicks), yTicks: ticks(a.yTicks) } : undefined;
  const aspect = num(o.aspect) && o.aspect > 0.2 && o.aspect < 2 ? o.aspect : undefined;
  return { spec: { kind, view, aspect, axes, points, items: good } };
}

// ── 글자: 문자는 기울임(수학 변수), 숫자·기호는 바로. a_1 → 아래첨자, x^2 → 위첨자 ──
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function richText(s: string): string {
  const src = s.replace(/-/g, "−").replace(/\*/g, "×");
  let out = "";
  const re = /([_^])\{?([^{}\s]{1,4}?)\}?(?=$|[^A-Za-z0-9])|([A-Za-z]+)|([^A-Za-z_^]+)/g;
  for (const m of src.matchAll(re)) {
    if (m[1]) {
      const shift = m[1] === "_" ? "sub" : "super";
      const italic = /[A-Za-z]/.test(m[2]);
      out += `<tspan baseline-shift="${shift}" font-size="${FS * 0.7}"${italic ? ' font-style="italic"' : ""}>${esc(m[2])}</tspan>`;
    } else if (m[3]) {
      // 함수 이름(sin, log)은 바로, 그 밖의 문자는 기울임
      out += /^(sin|cos|tan|log|ln|lim|max|min)$/.test(m[3]) ? esc(m[3]) : `<tspan font-style="italic">${esc(m[3])}</tspan>`;
    } else if (m[4]) out += esc(m[4]);
  }
  return out;
}

const OFF: Record<LabelPos, [number, number, string, string]> = {
  // dx, dy, text-anchor, dominant-baseline
  n: [0, -8, "middle", "auto"], s: [0, 8, "middle", "hanging"], e: [8, 0, "start", "middle"], w: [-8, 0, "end", "middle"],
  ne: [6, -6, "start", "auto"], nw: [-6, -6, "end", "auto"], se: [6, 6, "start", "hanging"], sw: [-6, 6, "end", "hanging"], c: [0, 0, "middle", "middle"],
};
function label(x: number, y: number, text: string, pos: LabelPos = "ne", edge = Infinity): string {
  // 오른쪽 끝에서 글자가 잘리면(긴 이름표) 안쪽 위로 돌린다. 축 이름(x)은 edge 없이 불러 그대로 둔다
  const width = text.length * FS * 0.5;
  if ((pos === "e" || pos === "ne" || pos === "se") && x + 8 + width > edge) pos = "nw";
  const [dx, dy, anchor, base] = OFF[pos] ?? OFF.ne;
  // 흰 테두리(paint-order)로 글자 밑을 지나는 선을 가린다
  return `<text x="${r2(x + dx)}" y="${r2(y + dy)}" font-family="${SERIF}" font-size="${FS}" text-anchor="${anchor}" dominant-baseline="${base}" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${richText(text)}</text>`;
}

// ── 표 ──
function renderTable(rows: string[][], header: boolean): string {
  const cols = Math.max(...rows.map((r) => r.length));
  const cw = Math.min(110, Math.max(48, Math.floor((W - 2 * 10) / cols)));
  const rh = 30;
  const w = cw * cols + 20;
  const h = rh * rows.length + 20;
  let s = `<svg viewBox="0 0 ${w} ${h}">`;
  rows.forEach((r, i) => {
    if (header && i === 0) s += `<rect x="10" y="10" width="${cw * cols}" height="${rh}" fill="#efefef"/>`;
    r.forEach((c, j) => (s += `<text x="${10 + j * cw + cw / 2}" y="${10 + i * rh + rh / 2}" font-family="${SERIF}" font-size="${FS}" text-anchor="middle" dominant-baseline="middle">${richText(c)}</text>`));
  });
  for (let i = 0; i <= rows.length; i++) s += `<line x1="10" y1="${10 + i * rh}" x2="${10 + cw * cols}" y2="${10 + i * rh}" stroke="#000" stroke-width="${i === 0 || i === rows.length ? LINE : THIN}"/>`;
  for (let j = 0; j <= cols; j++) s += `<line x1="${10 + j * cw}" y1="10" x2="${10 + j * cw}" y2="${10 + rh * rows.length}" stroke="#000" stroke-width="${THIN}"/>`;
  return s + "</svg>";
}

// ── 그래프·도형 ──
export function renderFigure(spec: FigureSpec): string {
  if (spec.kind === "table" && spec.table) return renderTable(spec.table.rows, spec.table.header !== false);
  const v = spec.view!;
  const iw = W - 2 * M;
  const ratio = spec.aspect ?? Math.min(1.3, Math.max(0.45, (v.ymax - v.ymin) / (v.xmax - v.xmin)));
  const ih = Math.round(iw * ratio);
  const H = ih + 2 * M;
  const sx = (x: number) => M + ((x - v.xmin) / (v.xmax - v.xmin)) * iw;
  const sy = (y: number) => M + ((v.ymax - y) / (v.ymax - v.ymin)) * ih;
  const pts = spec.points ?? {};
  const P = (p: PtRef): Pt | null => (typeof p === "string" ? pts[p] ?? null : Array.isArray(p) && num(p[0]) && num(p[1]) ? p : null);
  const XY = (p: PtRef): [number, number] | null => {
    const q = P(p);
    return q ? [sx(q[0]), sy(q[1])] : null;
  };
  const dash = (d?: boolean) => (d ? ` stroke-dasharray="${DASH}"` : "");
  const back: string[] = []; // 색칠(맨 아래)
  const mid: string[] = []; // 선
  const front: string[] = []; // 점·글자(맨 위)

  // 축
  const ax = spec.axes;
  if (ax && (ax.x !== false || ax.y !== false)) {
    const ox = sx(Math.min(Math.max(0, v.xmin), v.xmax));
    const oy = sy(Math.min(Math.max(0, v.ymin), v.ymax));
    if (ax.x !== false) {
      mid.push(`<line x1="${r2(M - 10)}" y1="${r2(oy)}" x2="${r2(W - M + 12)}" y2="${r2(oy)}" stroke="#000" stroke-width="${AXIS}" marker-end="url(#arw)"/>`);
      front.push(label(W - M + 14, oy, ax.xLabel ?? "x", "e"));
    }
    if (ax.y !== false) {
      mid.push(`<line x1="${r2(ox)}" y1="${r2(H - M + 10)}" x2="${r2(ox)}" y2="${r2(M - 12)}" stroke="#000" stroke-width="${AXIS}" marker-end="url(#arw)"/>`);
      front.push(label(ox, M - 14, ax.yLabel ?? "y", "n"));
    }
    if (ax.origin !== false && v.xmin <= 0 && v.xmax >= 0 && v.ymin <= 0 && v.ymax >= 0) front.push(label(ox - 2, oy + 2, "O", "sw"));
    for (const t of ax.xTicks ?? []) {
      if (t.v < v.xmin || t.v > v.xmax) continue;
      mid.push(`<line x1="${r2(sx(t.v))}" y1="${r2(oy - 3)}" x2="${r2(sx(t.v))}" y2="${r2(oy + 3)}" stroke="#000" stroke-width="${THIN}"/>`);
      front.push(label(sx(t.v), oy + 2, t.label ?? fmt(t.v), "s"));
    }
    for (const t of ax.yTicks ?? []) {
      if (t.v < v.ymin || t.v > v.ymax) continue;
      mid.push(`<line x1="${r2(ox - 3)}" y1="${r2(sy(t.v))}" x2="${r2(ox + 3)}" y2="${r2(sy(t.v))}" stroke="#000" stroke-width="${THIN}"/>`);
      front.push(label(ox - 2, sy(t.v), t.label ?? fmt(t.v), "w"));
    }
  }

  for (const it of spec.items ?? []) {
    switch (it.type) {
      case "function": {
        const f = compileExpr(it.expr)!;
        const a = Math.max(v.xmin, it.domain?.[0] ?? v.xmin);
        const b = Math.min(v.xmax, it.domain?.[1] ?? v.xmax);
        if (b <= a) break;
        const d = plotPath(f, a, b, v, sx, sy);
        if (d) mid.push(`<path d="${d}" fill="none" stroke="#000" stroke-width="${LINE}"${dash(it.dashed)}/>`);
        const ends = it.ends ?? ["none", "none"];
        [a, b].forEach((x, i) => {
          const y = f(x);
          if (ends[i] !== "none" && Number.isFinite(y) && y >= v.ymin && y <= v.ymax)
            front.push(`<circle cx="${r2(sx(x))}" cy="${r2(sy(y))}" r="2.8" fill="${ends[i] === "open" ? "#fff" : "#000"}" stroke="#000" stroke-width="${THIN}"/>`);
        });
        if (it.label) {
          const lx = it.labelAt ?? a + (b - a) * 0.85;
          const ly = f(lx);
          if (Number.isFinite(ly)) front.push(label(sx(lx), sy(Math.min(v.ymax, Math.max(v.ymin, ly))), it.label, "e", W - 4));
        }
        break;
      }
      case "point": {
        const p = XY(it.at);
        const q = P(it.at);
        if (!p || !q) break;
        if (it.guides && ax) {
          const ox = sx(Math.min(Math.max(0, v.xmin), v.xmax));
          const oy = sy(Math.min(Math.max(0, v.ymin), v.ymax));
          mid.push(`<path d="M${r2(p[0])} ${r2(p[1])}V${r2(oy)}M${r2(p[0])} ${r2(p[1])}H${r2(ox)}" fill="none" stroke="#000" stroke-width="${THIN}" stroke-dasharray="${DASH}"/>`);
        }
        if (it.dot !== "none") front.push(`<circle cx="${r2(p[0])}" cy="${r2(p[1])}" r="2.8" fill="${it.dot === "open" ? "#fff" : "#000"}" stroke="#000" stroke-width="${THIN}"/>`);
        const name = it.label ?? (typeof it.at === "string" ? it.at : "");
        if (name) front.push(label(p[0], p[1], name, it.pos ?? "ne", W - 4));
        break;
      }
      case "segment": {
        const a = XY(it.from);
        const b = XY(it.to);
        if (a && b) mid.push(`<line x1="${r2(a[0])}" y1="${r2(a[1])}" x2="${r2(b[0])}" y2="${r2(b[1])}" stroke="#000" stroke-width="${LINE}"${dash(it.dashed)}${it.arrow ? ' marker-end="url(#arw)"' : ""}/>`);
        break;
      }
      case "line": {
        const a = P(it.through[0]);
        const b = P(it.through[1]);
        if (!a || !b) break;
        const seg = clipLine(a, b, v);
        if (seg) {
          mid.push(`<line x1="${r2(sx(seg[0][0]))}" y1="${r2(sy(seg[0][1]))}" x2="${r2(sx(seg[1][0]))}" y2="${r2(sy(seg[1][1]))}" stroke="#000" stroke-width="${LINE}"${dash(it.dashed)}/>`);
          if (it.label) front.push(label(sx(seg[1][0]), sy(seg[1][1]), it.label, "e", W - 4));
        }
        break;
      }
      case "polygon": {
        const ps = it.points.map(XY).filter((p): p is [number, number] => !!p);
        if (ps.length < 2) break;
        const d = ps.map((p) => `${r2(p[0])},${r2(p[1])}`).join(" ");
        if (it.fill) back.push(`<polygon points="${d}" fill="${GRAY}" stroke="none"/>`);
        mid.push(`<polygon points="${d}" fill="none" stroke="#000" stroke-width="${LINE}" stroke-linejoin="round"${dash(it.dashed)}/>`);
        break;
      }
      case "circle": {
        const c = XY(it.center);
        if (!c || !num(it.r)) break;
        const rx = (it.r / (v.xmax - v.xmin)) * iw;
        const ry = (it.r / (v.ymax - v.ymin)) * ih;
        mid.push(`<ellipse cx="${r2(c[0])}" cy="${r2(c[1])}" rx="${r2(rx)}" ry="${r2(ry)}" fill="${it.fill ? GRAY : "none"}" stroke="#000" stroke-width="${LINE}"${dash(it.dashed)}/>`);
        break;
      }
      case "arc": {
        const c = P(it.center);
        if (!c || !num(it.r) || !num(it.start) || !num(it.end)) break;
        const n = 48;
        let d = "";
        for (let i = 0; i <= n; i++) {
          const t = ((it.start + ((it.end - it.start) * i) / n) * Math.PI) / 180;
          d += `${i ? "L" : "M"}${r2(sx(c[0] + it.r * Math.cos(t)))} ${r2(sy(c[1] + it.r * Math.sin(t)))}`;
        }
        mid.push(`<path d="${d}" fill="none" stroke="#000" stroke-width="${LINE}"${dash(it.dashed)}/>`);
        break;
      }
      case "angle": {
        const o = XY(it.vertex);
        const a = XY(it.from);
        const b = XY(it.to);
        if (!o || !a || !b) break;
        const ua = unit(o, a);
        const ub = unit(o, b);
        if (it.right) {
          const k = 10;
          const p1 = [o[0] + ua[0] * k, o[1] + ua[1] * k];
          const p2 = [p1[0] + ub[0] * k, p1[1] + ub[1] * k];
          const p3 = [o[0] + ub[0] * k, o[1] + ub[1] * k];
          mid.push(`<polyline points="${r2(p1[0])},${r2(p1[1])} ${r2(p2[0])},${r2(p2[1])} ${r2(p3[0])},${r2(p3[1])}" fill="none" stroke="#000" stroke-width="${THIN}"/>`);
        } else {
          const rr = 16;
          let t1 = Math.atan2(ua[1], ua[0]);
          let t2 = Math.atan2(ub[1], ub[0]);
          if (t2 - t1 > Math.PI) t1 += 2 * Math.PI;
          if (t1 - t2 > Math.PI) t2 += 2 * Math.PI;
          let d = "";
          for (let i = 0; i <= 16; i++) {
            const t = t1 + ((t2 - t1) * i) / 16;
            d += `${i ? "L" : "M"}${r2(o[0] + rr * Math.cos(t))} ${r2(o[1] + rr * Math.sin(t))}`;
          }
          mid.push(`<path d="${d}" fill="none" stroke="#000" stroke-width="${THIN}"/>`);
          if (it.label) {
            const tm = (t1 + t2) / 2;
            front.push(label(o[0] + (rr + 11) * Math.cos(tm), o[1] + (rr + 11) * Math.sin(tm), it.label, "c"));
          }
        }
        break;
      }
      case "mark": {
        const a = XY(it.from);
        const b = XY(it.to);
        if (!a || !b) break;
        const u = unit(a, b);
        const nx = -u[1];
        const ny = u[0];
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const count = Math.min(3, Math.max(1, it.count ?? 1));
        for (let i = 0; i < count; i++) {
          const off = (i - (count - 1) / 2) * 4;
          const cx = mx + u[0] * off;
          const cy = my + u[1] * off;
          mid.push(`<line x1="${r2(cx - nx * 5)}" y1="${r2(cy - ny * 5)}" x2="${r2(cx + nx * 5)}" y2="${r2(cy + ny * 5)}" stroke="#000" stroke-width="${THIN}"/>`);
        }
        break;
      }
      case "shade": {
        if (it.points?.length) {
          const ps = it.points.map(XY).filter((p): p is [number, number] => !!p);
          if (ps.length >= 3) back.push(`<polygon points="${ps.map((p) => `${r2(p[0])},${r2(p[1])}`).join(" ")}" fill="${GRAY}" stroke="none"/>`);
        } else if (it.upper && num(it.from) && num(it.to)) {
          const fu = compileExpr(it.upper)!;
          const fl = it.lower ? compileExpr(it.lower)! : () => 0;
          const n = 80;
          const top: string[] = [];
          const bot: string[] = [];
          for (let i = 0; i <= n; i++) {
            const x = it.from + ((it.to - it.from) * i) / n;
            const yu = clampY(fu(x), v);
            const yl = clampY(fl(x), v);
            top.push(`${r2(sx(x))},${r2(sy(yu))}`);
            bot.unshift(`${r2(sx(x))},${r2(sy(yl))}`);
          }
          back.push(`<polygon points="${[...top, ...bot].join(" ")}" fill="${GRAY}" stroke="none"/>`);
        }
        break;
      }
      case "curve": {
        const ps = (it.points ?? []).map(XY).filter((p): p is [number, number] => !!p);
        if (ps.length < 2) break;
        mid.push(`<path d="${ps.map((p, i) => `${i ? "L" : "M"}${r2(p[0])} ${r2(p[1])}`).join("")}" fill="none" stroke="#000" stroke-width="${LINE}" stroke-linejoin="round"${dash(it.dashed)}/>`);
        break;
      }
      case "text": {
        const p = XY(it.at);
        if (p && it.text) front.push(label(p[0], p[1], String(it.text).slice(0, 30), it.pos ?? "c"));
        break;
      }
    }
  }

  const defs = `<defs><marker id="arw" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1L9 5L0 9" fill="none" stroke="#000" stroke-width="1.3"/></marker></defs>`;
  return `<svg viewBox="0 0 ${W} ${H}">${defs}${back.join("")}${mid.join("")}${front.join("")}</svg>`;
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}
function unit(a: [number, number], b: [number, number]): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
}
function clampY(y: number, v: { ymin: number; ymax: number }): number {
  return Number.isFinite(y) ? Math.min(v.ymax, Math.max(v.ymin, y)) : v.ymin;
}

// 직선을 그림 범위 안으로 자른다
function clipLine(a: Pt, b: Pt, v: { xmin: number; xmax: number; ymin: number; ymax: number }): [Pt, Pt] | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = -Infinity;
  let t1 = Infinity;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    return true;
  };
  if (!clip(-dx, a[0] - v.xmin) || !clip(dx, v.xmax - a[0]) || !clip(-dy, a[1] - v.ymin) || !clip(dy, v.ymax - a[1])) return null;
  if (!(t0 < t1) || !Number.isFinite(t0) || !Number.isFinite(t1)) return null;
  return [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]];
}

// 함수 곡선: 촘촘히 계산하고, 범위를 벗어나거나 끊기는 곳(점근선)에서 선을 나눈다
function plotPath(
  f: (x: number) => number,
  a: number,
  b: number,
  v: { xmin: number; xmax: number; ymin: number; ymax: number },
  sx: (x: number) => number,
  sy: (y: number) => number
): string {
  const n = 600;
  const span = v.ymax - v.ymin;
  let d = "";
  let pen = false;
  let prev: [number, number] | null = null;
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    const y = f(x);
    const ok = Number.isFinite(y);
    const inside = ok && y >= v.ymin - span * 0.02 && y <= v.ymax + span * 0.02;
    const jump = prev && ok && Math.abs(y - prev[1]) > span * 0.9; // 점근선 건너뛰기
    if (inside && !jump) {
      if (!pen && prev && Number.isFinite(prev[1])) {
        // 범위 밖에서 들어올 때: 가장자리에서 시작
        const yb = prev[1] > v.ymax ? v.ymax : prev[1] < v.ymin ? v.ymin : null;
        if (yb !== null) {
          const xb = prev[0] + ((x - prev[0]) * (yb - prev[1])) / (y - prev[1]);
          d += `M${r2(sx(xb))} ${r2(sy(yb))}`;
          pen = true;
        }
      }
      d += `${pen ? "L" : "M"}${r2(sx(x))} ${r2(sy(Math.min(v.ymax, Math.max(v.ymin, y))))}`;
      pen = true;
    } else if (pen && ok && !jump && prev) {
      // 범위 밖으로 나갈 때: 가장자리까지 긋고 멈춤
      const yb = y > v.ymax ? v.ymax : v.ymin;
      const xb = prev[0] + ((x - prev[0]) * (yb - prev[1])) / (y - prev[1]);
      d += `L${r2(sx(xb))} ${r2(sy(yb))}`;
      pen = false;
    } else pen = false;
    prev = ok ? [x, y] : null;
  }
  return d;
}

// AI에게 줄 설계도 작성법(형식이 바뀌면 parseFigureSpec과 함께 고친다)
export const FIGURE_SPEC_GUIDE = `그림을 "설계도" JSON 하나로 적는다. 실제 그리기(선 굵기·화살표·글꼴)는 프로그램이 한다. 좌표는 모두 수학 좌표(원본 눈금 기준)다.
{
 "kind": "graph" | "geometry" | "table",
 "view": {"xmin":-1,"xmax":5,"ymin":-2,"ymax":5},   // 보이는 범위(그림 여백 포함). geometry도 점 좌표를 담는 범위로 적는다
 "aspect": 0.8,                                    // 원본 그림의 세로/가로 비율
 "axes": {"xTicks":[{"v":1},{"v":3}], "yTicks":[{"v":3,"label":"a"}]},  // 좌표축이 있을 때만. 원본에 적힌 눈금만, 글자가 다르면 label
 "points": {"A":[0.27,2], "B":[3.73,2]},           // 이름 있는 점(아래 items에서 "A"처럼 부른다)
 "items": [ ... ],
 "table": {"rows":[["x","1","2"],["f(x)","3","5"]], "header":true}  // kind가 table일 때만
}
items 종류(원본에 있는 것만):
- {"type":"function","expr":"x^2-4x+3","domain":[-0.5,4.5],"dashed":false,"label":"y=f(x)","labelAt":4.2,"ends":["none","open"]}
  expr는 x만 쓰는 계산식(+ - * / ^ 괄호, sqrt abs sin cos tan exp ln log2 log10 pi e, |x|). 원본 모양을 맞추는 식을 쓴다.
  구간마다 식이 다르면 function을 여러 개로 나눈다. ends는 구간 끝점 표시(open=빈 동그라미, closed=찬 동그라미, none)
- {"type":"point","at":"A","pos":"ne","dot":"filled","guides":true}   pos는 이름 위치(n s e w ne nw se sw), dot: filled|open|none, guides: 축까지 점선
- {"type":"segment","from":"A","to":[3,0],"dashed":true}
- {"type":"line","through":["A","B"],"dashed":true,"label":"y=k"}   // 그림 끝까지 이어지는 직선(점근선 등)
- {"type":"polygon","points":["A","B","C"],"fill":false}
- {"type":"circle","center":"O","r":2} / {"type":"arc","center":"O","r":2,"start":0,"end":90}  (각도는 도)
- {"type":"angle","vertex":"A","from":"B","to":"C","right":true} / {"type":"angle","vertex":"B","from":"C","to":"A","label":"θ"}
- {"type":"mark","from":"A","to":"B","count":1}   같은 길이 표시(짧은 금)
- {"type":"shade","upper":"-x^2+2x+2","lower":"0","from":0,"to":2} 또는 {"type":"shade","points":["A","B","C"]}  색칠한 영역
- {"type":"text","at":[3,-0.2],"text":"6","pos":"s"}   길이·이름 같은 글자. 아래첨자 a_1, 위첨자 x^2
규칙: 원본에 없는 점·선·글자를 더하지 않는다. 답·풀이를 그리지 않는다. 좌표는 원본 비율과 위치를 따른다.

입체도형(기둥·뿔·정육면체·원기둥·원뿔·구)은 kind를 "solid"로 하고 꼭짓점의 3D 좌표만 적는다(x 오른쪽, y 안쪽(깊이), z 위).
안 보이는 모서리(점선)와 보는 방향은 프로그램이 계산한다. 다면체 모서리를 segment로 따로 적지 않는다.
{
 "kind": "solid",
 "points3": {"A":[0,0,4],"B":[4,0,4],"C":[2,3,4],"D":[0,0,0],"E":[4,0,0],"F":[2,3,0]},   // 이름 있는 꼭짓점(이름은 자동으로 붙는다)
 "items": [
  {"type":"polyhedron","vertices":["A","B","C","D","E","F"],"fill":true},   // 볼록한 다면체 하나(꼭짓점 이름 모두). 입체가 여럿이면 여러 개
  {"type":"cylinder","base":[0,0,0],"r":2,"h":5} / {"type":"cone","base":"H","r":3,"h":6} / {"type":"sphere","center":"O","r":3},   // 밑면이 바닥(z 일정)에 놓인 것만
  {"type":"segment","from":"A","to":[2,0,0],"dashed":true},   // 높이·대각선·반지름처럼 모서리가 아닌 선(안 보이면 dashed)
  {"type":"text","at":[2,0,0],"text":"16","pos":"s"},          // 길이·각도 글자(3D 좌표)
  {"type":"angle","vertex":"H","from":"O","to":"B","right":true} / {"type":"angle","vertex":"C","from":"A","to":"B","label":"30°"},
  {"type":"mark","from":"A","to":"B","count":1}, {"type":"face","points":["A","C","F"]}   // 같은 길이 표시, 색칠할 단면
 ]
}
- 실제 길이 비율대로 좌표를 잡는다(밑변 16, 높이 10이면 그 비율). 닮은 입체 둘은 x를 띄워 나란히 놓는다.
- 오목한 입체, 잘라 낸 입체, 전개도, 회전체 단면처럼 위 방법으로 그릴 수 없는 그림이면 {"kind":"unsupported","reason":"이유"} 만 적는다.
위 // 뒤는 설명이다. 답에는 주석 없는 JSON 하나만 적는다.`;
