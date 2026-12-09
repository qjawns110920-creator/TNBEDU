// 입체도형 설계도(kind: "solid") → 평면 그림 설계도(geometry). 그리기는 figure-spec.ts의 renderFigure가 한다.
// AI는 꼭짓점의 3D 좌표(x 오른쪽, y 안쪽(깊이), z 위)만 적는다. 앱이 교과서처럼 앞면은 그대로, 깊이는 비스듬히 그리고
// (사투영), 다면체는 볼록 껍질을 계산해 안 보이는 모서리를 자동으로 점선으로 그린다. 원기둥·원뿔·구는 뒤쪽 테두리를 점선으로.
// 2026-12-09 원장님 결정: 입체도형도 AI 변형·그림 다시 그리기에서 그린다.
import type { FigureItem, FigureSpec, Pt } from "./figure-spec";

export type P3 = [number, number, number];
type Ref3 = string | P3;
type LabelPos = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "c";

export type SolidItem =
  | { type: "polyhedron"; vertices: string[]; fill?: boolean }
  | { type: "cylinder"; base: Ref3; r: number; h: number; fill?: boolean }
  | { type: "cone"; base: Ref3; r: number; h: number; fill?: boolean }
  | { type: "sphere"; center: Ref3; r: number; fill?: boolean }
  | { type: "segment"; from: Ref3; to: Ref3; dashed?: boolean }
  | { type: "point"; at: Ref3; label?: string; pos?: LabelPos; dot?: "filled" | "open" | "none" }
  | { type: "text"; at: Ref3; text: string; pos?: LabelPos }
  | { type: "angle"; vertex: Ref3; from: Ref3; to: Ref3; label?: string; right?: boolean }
  | { type: "mark"; from: Ref3; to: Ref3; count?: number }
  | { type: "face"; points: Ref3[] }; // 단면 등 색칠할 면

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isP3 = (p: unknown): p is P3 => Array.isArray(p) && p.length === 3 && p.every(num);
const EPS = 1e-6;

// ── 3D 계산 ──
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: P3) => Math.hypot(a[0], a[1], a[2]);

export interface Projection {
  project(p: P3): Pt;
  toViewer: P3; // 보는 사람 쪽 방향(면의 바깥 방향과 내적이 양수면 보이는 면)
}

// 사투영: 앞면(xz)은 그대로, 깊이(y)는 angle도 방향으로 depth배
export function obliqueProjection(angleDeg = 35, depth = 0.5): Projection {
  const a = (angleDeg * Math.PI) / 180;
  const kx = depth * Math.cos(a);
  const ky = depth * Math.sin(a);
  return { project: (p) => [p[0] + kx * p[1], p[2] + ky * p[1]], toViewer: [kx, -1, ky] };
}

export interface HullFace {
  ids: number[]; // 꼭짓점 번호(면 둘레 순서)
  normal: P3; // 바깥 방향
}

// 점 몇십 개의 볼록 껍질 면(모든 세 점 조합으로 평면을 만들고, 나머지가 모두 한쪽이면 면). 평면이면 []
export function convexHullFaces(pts: P3[]): HullFace[] {
  const n = pts.length;
  const scale = Math.max(1, ...pts.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2]))));
  const eps = 1e-7 * scale;
  const seen = new Set<string>();
  const faces: HullFace[] = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        let nrm = cross(sub(pts[j], pts[i]), sub(pts[k], pts[i]));
        const l = len(nrm);
        if (l < eps * scale) continue;
        nrm = [nrm[0] / l, nrm[1] / l, nrm[2] / l];
        const d = dot(nrm, pts[i]);
        let pos = false;
        let neg = false;
        for (const p of pts) {
          const s = dot(nrm, p) - d;
          if (s > eps * 10) pos = true;
          else if (s < -eps * 10) neg = true;
          if (pos && neg) break;
        }
        if (pos && neg) continue;
        if (!pos && !neg) return []; // 모든 점이 한 평면
        if (pos) nrm = [-nrm[0], -nrm[1], -nrm[2]]; // 나머지가 바깥쪽에 있으면 뒤집는다
        const on = pts.map((p, idx) => ({ idx, s: Math.abs(dot(nrm, p) - dot(nrm, pts[i])) })).filter((x) => x.s <= eps * 10).map((x) => x.idx);
        const key = on.slice().sort((a, b) => a - b).join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        // 면 위의 점들을 둘레 순서로
        const c = on.reduce<P3>((acc, idx) => [acc[0] + pts[idx][0] / on.length, acc[1] + pts[idx][1] / on.length, acc[2] + pts[idx][2] / on.length], [0, 0, 0]);
        const u0 = sub(pts[on[0]], c);
        const u = len(u0) > 0 ? (u0.map((x) => x / len(u0)) as P3) : ([1, 0, 0] as P3);
        const w = cross(nrm, u);
        const ordered = on.slice().sort((a, b) => {
          const pa = sub(pts[a], c);
          const pb = sub(pts[b], c);
          return Math.atan2(dot(pa, w), dot(pa, u)) - Math.atan2(dot(pb, w), dot(pb, u));
        });
        faces.push({ ids: ordered, normal: nrm });
      }
  return faces;
}

// 모서리마다 보이는지: 보이는 면에 붙은 모서리는 실선, 아니면 점선
export function hullEdges(pts: P3[], toViewer: P3): { a: number; b: number; visible: boolean }[] {
  const faces = convexHullFaces(pts);
  const v = toViewer.map((x) => x / len(toViewer)) as P3;
  const edges = new Map<string, { a: number; b: number; visible: boolean }>();
  for (const f of faces) {
    const vis = dot(f.normal, v) > EPS;
    f.ids.forEach((a, i) => {
      const b = f.ids[(i + 1) % f.ids.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      const e = edges.get(key) ?? { a: Math.min(a, b), b: Math.max(a, b), visible: false };
      e.visible = e.visible || vis;
      edges.set(key, e);
    });
  }
  return [...edges.values()];
}

export function visibleFaces(pts: P3[], toViewer: P3): number[][] {
  const v = toViewer.map((x) => x / len(toViewer)) as P3;
  return convexHullFaces(pts)
    .filter((f) => dot(f.normal, v) > EPS)
    .map((f) => f.ids);
}

// ── 설계도 읽기 → 평면 설계도 ──
const LABEL_POS: LabelPos[] = ["e", "ne", "n", "nw", "w", "sw", "s", "se"];
function posAway(p: Pt, c: Pt): LabelPos {
  const dx = p[0] - c[0];
  const dy = p[1] - c[1];
  if (Math.hypot(dx, dy) < 1e-9) return "ne";
  const t = Math.atan2(dy, dx); // 수학 좌표(위가 +)
  const k = Math.round(t / (Math.PI / 4));
  return LABEL_POS[((k % 8) + 8) % 8];
}

export function compileSolid(raw: Record<string, unknown>): { spec: FigureSpec } | { error: string } {
  const p3raw = raw.points3 && typeof raw.points3 === "object" ? (raw.points3 as Record<string, unknown>) : {};
  const points3: Record<string, P3> = {};
  for (const [k, p] of Object.entries(p3raw)) if (/^[A-Za-z][A-Za-z0-9_'′″]{0,5}$/.test(k) && isP3(p)) points3[k] = [p[0], p[1], p[2]];
  const v3 = (raw.view3d && typeof raw.view3d === "object" ? raw.view3d : {}) as { angle?: unknown; depth?: unknown };
  // 기본 보는 방향: 다면체가 있으면 교과서 기둥·뿔처럼 비스듬히(35°, 0.5배),
  // 둥근 입체(원기둥·원뿔·구)만 있으면 정면에서 조금 위(밑면이 가로로 납작한 타원)
  const rawItems = Array.isArray(raw.items) ? (raw.items as { type?: unknown }[]) : [];
  const hasPoly = rawItems.some((it) => it?.type === "polyhedron");
  const angle = num(v3.angle) && v3.angle >= 10 && v3.angle <= 90 ? v3.angle : hasPoly ? 35 : 90;
  const depth = num(v3.depth) && v3.depth >= 0.2 && v3.depth <= 1 ? v3.depth : hasPoly ? 0.5 : 0.3;
  const proj = obliqueProjection(angle, depth);
  const R = (r: unknown): P3 | null => (typeof r === "string" ? (points3[r] ?? null) : isP3(r) ? r : null);

  const items: FigureItem[] = [];
  const pts2: Record<string, Pt> = {};
  for (const [k, p] of Object.entries(points3)) pts2[k] = proj.project(p);
  const all: Pt[] = Object.values(pts2);
  const add2 = (p: P3): Pt => {
    const q = proj.project(p);
    all.push(q);
    return q;
  };
  const curve = (ps: P3[], dashed: boolean) => items.push({ type: "curve", points: ps.map(add2), dashed } as FigureItem);
  const groupOf: Record<string, Pt> = {}; // 꼭짓점 이름 → 그 입체의 가운데(이름 자리 정하기용)
  let solids = 0;

  const list = (Array.isArray(raw.items) ? raw.items : []).slice(0, 60) as SolidItem[];
  const extras: FigureItem[] = []; // 선분·글자 등(입체 위에 그린다)
  const labelled = new Set<string>();
  for (const it of list) {
    if (!it || typeof it !== "object") continue;
    switch (it.type) {
      case "polyhedron": {
        const names = (Array.isArray(it.vertices) ? it.vertices : []).filter((n) => typeof n === "string" && points3[n]).slice(0, 40);
        if (names.length < 4) return { error: "다면체 꼭짓점이 4개보다 적어요" };
        const ps = names.map((n) => points3[n]);
        const faces = convexHullFaces(ps);
        if (!faces.length) return { error: "다면체 꼭짓점이 한 평면 위에 있어요" };
        if (it.fill) for (const f of visibleFaces(ps, proj.toViewer)) items.push({ type: "shade", points: f.map((i) => names[i]) });
        for (const e of hullEdges(ps, proj.toViewer)) items.push({ type: "segment", from: names[e.a], to: names[e.b], dashed: !e.visible });
        const cs = names.map((n) => pts2[n]);
        const c: Pt = [cs.reduce((s, p) => s + p[0], 0) / cs.length, cs.reduce((s, p) => s + p[1], 0) / cs.length];
        for (const n of names) groupOf[n] ??= c;
        solids++;
        break;
      }
      case "cylinder":
      case "cone": {
        const b = R(it.base);
        if (!b || !num(it.r) || !num(it.h) || it.r <= 0 || it.h <= 0) return { error: `${it.type === "cone" ? "원뿔" : "원기둥"}의 밑면 중심·반지름·높이가 잘못됐어요` };
        const circle = (z: number, t: number): P3 => [b[0] + it.r * Math.cos(t), b[1] + it.r * Math.sin(t), b[2] + z];
        // 투영한 밑면 타원에서 좌우 끝(실루엣)이 되는 각: x' = r cos t + kx r sin t 가 최대·최소
        const kx = proj.toViewer[0];
        const t1 = Math.atan(kx); // 오른쪽 끝(최대)
        const t2 = t1 + Math.PI; // 왼쪽 끝
        const arc = (z: number, from: number, to: number) => Array.from({ length: 41 }, (_, i) => circle(z, from + ((to - from) * i) / 40));
        // 앞쪽(안쪽 깊이 y가 작은 쪽, sin t < 0) 반은 실선, 뒤쪽 반은 점선
        if (it.type === "cylinder") {
          if (it.fill) items.push({ type: "shade", points: [...arc(0, t2, t2 + Math.PI), ...arc(it.h, t1, t1 + Math.PI)].map(add2) } as FigureItem);
          curve(arc(0, t2, t2 + Math.PI), false); // 밑면 앞
          curve(arc(0, t1, t1 + Math.PI), true); // 밑면 뒤
          curve(arc(it.h, 0, 2 * Math.PI), false); // 윗면 전체
          curve([circle(0, t1), circle(it.h, t1)], false);
          curve([circle(0, t2), circle(it.h, t2)], false);
        } else {
          const apex: P3 = [b[0], b[1], b[2] + it.h];
          const A = proj.project(apex);
          // 꼭짓점에서 밑면 타원에 그은 접선의 접점(수치로 찾음)
          const P = (t: number) => proj.project(circle(0, t));
          const g = (t: number) => {
            const p = P(t);
            const dp = [(P(t + 1e-4)[0] - P(t - 1e-4)[0]) / 2e-4, (P(t + 1e-4)[1] - P(t - 1e-4)[1]) / 2e-4];
            return (p[0] - A[0]) * dp[1] - (p[1] - A[1]) * dp[0];
          };
          const roots: number[] = [];
          const N = 720;
          for (let i = 0; i < N; i++) {
            let a = (2 * Math.PI * i) / N;
            let c = (2 * Math.PI * (i + 1)) / N;
            if (g(a) === 0) roots.push(a);
            else if (g(a) * g(c) < 0) {
              for (let k = 0; k < 40; k++) {
                const m = (a + c) / 2;
                if (g(a) * g(m) <= 0) c = m;
                else a = m;
              }
              roots.push((a + c) / 2);
            }
          }
          if (roots.length >= 2) {
            let [ra, rb] = [roots[0], roots[1]];
            // 앞쪽 호(가장 앞 점 t=-π/2가 들어 있는 호)는 실선
            const front = (t: number) => Math.sin(t) < 0;
            const mid = (ra + rb) / 2;
            if (!front(mid)) [ra, rb] = [rb, ra + 2 * Math.PI];
            if (it.fill) items.push({ type: "shade", points: [apex, ...arc(0, ra, rb)].map(add2) } as FigureItem);
            curve(arc(0, ra, rb), false);
            curve(arc(0, rb, ra + 2 * Math.PI), true);
            curve([apex, circle(0, ra)], false);
            curve([apex, circle(0, rb)], false);
          } else {
            // 꼭짓점이 타원 안에 보이면(위에서 내려다봄) 밑면 전체 실선
            curve(arc(0, 0, 2 * Math.PI), false);
            curve([apex, circle(0, t1)], false);
            curve([apex, circle(0, t2)], false);
          }
          add2(apex);
        }
        solids++;
        break;
      }
      case "sphere": {
        const c = R(it.center);
        if (!c || !num(it.r) || it.r <= 0) return { error: "구의 중심·반지름이 잘못됐어요" };
        const C = add2(c);
        // 겉 테두리는 원(투영과 상관없이 둥글게), 적도는 타원(앞 실선, 뒤 점선)
        items.push({ type: "curve", points: Array.from({ length: 73 }, (_, i) => [C[0] + it.r * Math.cos((i * Math.PI) / 36), C[1] + it.r * Math.sin((i * Math.PI) / 36)] as Pt), dashed: false } as FigureItem);
        all.push([C[0] + it.r, C[1] + it.r], [C[0] - it.r, C[1] - it.r]);
        const eq = (from: number, to: number) => Array.from({ length: 41 }, (_, i) => {
          const t = from + ((to - from) * i) / 40;
          return [C[0] + it.r * Math.cos(t), C[1] + it.r * 0.3 * Math.sin(t)] as Pt;
        });
        items.push({ type: "curve", points: eq(Math.PI, 2 * Math.PI), dashed: false } as FigureItem);
        items.push({ type: "curve", points: eq(0, Math.PI), dashed: true } as FigureItem);
        solids++;
        break;
      }
      case "segment": {
        const a = R(it.from);
        const b = R(it.to);
        if (a && b) extras.push({ type: "segment", from: add2(a), to: add2(b), dashed: !!it.dashed });
        break;
      }
      case "point": {
        if (typeof it.at === "string") labelled.add(it.at);
        const a = R(it.at);
        if (!a) break;
        const q = add2(a);
        const name = it.label ?? (typeof it.at === "string" ? it.at : "");
        const c = typeof it.at === "string" ? groupOf[it.at] : undefined;
        extras.push({ type: "point", at: q, label: name || undefined, pos: it.pos ?? (c ? posAway(q, c) : "ne"), dot: it.dot ?? "none" });
        break;
      }
      case "text": {
        const a = R(it.at);
        if (a && it.text) extras.push({ type: "text", at: add2(a), text: String(it.text).slice(0, 30), pos: it.pos ?? "c" });
        break;
      }
      case "angle": {
        const o = R(it.vertex);
        const a = R(it.from);
        const b = R(it.to);
        if (o && a && b) extras.push({ type: "angle", vertex: add2(o), from: add2(a), to: add2(b), label: it.label, right: !!it.right });
        break;
      }
      case "mark": {
        const a = R(it.from);
        const b = R(it.to);
        if (a && b) extras.push({ type: "mark", from: add2(a), to: add2(b), count: it.count });
        break;
      }
      case "face": {
        const ps = (Array.isArray(it.points) ? it.points : []).map(R).filter((p): p is P3 => !!p);
        if (ps.length >= 3) items.unshift({ type: "shade", points: ps.map(add2) });
        break;
      }
    }
  }
  if (!solids && !items.length && !extras.length) return { error: "그릴 입체가 없어요" };

  // 꼭짓점 이름: 따로 적지 않은 이름도 자동으로(입체 가운데에서 바깥쪽으로)
  const overall: Pt = all.length ? [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length] : [0, 0];
  for (const [k, q] of Object.entries(pts2)) {
    if (labelled.has(k) || k.startsWith("_") || !groupOf[k]) continue;
    extras.push({ type: "point", at: q, label: k, pos: posAway(q, groupOf[k] ?? overall), dot: "none" });
  }

  // 보이는 범위: 모든 점을 담고 여백(이름표 자리)을 둔다. 가로세로 비율은 그대로(찌그러지지 않게)
  let xmin = Math.min(...all.map((p) => p[0]));
  let xmax = Math.max(...all.map((p) => p[0]));
  let ymin = Math.min(...all.map((p) => p[1]));
  let ymax = Math.max(...all.map((p) => p[1]));
  if (!Number.isFinite(xmin) || !Number.isFinite(ymin)) return { error: "좌표가 없어요" };
  const span = Math.max(xmax - xmin, ymax - ymin, 1e-6);
  const pad = span * 0.1;
  xmin -= pad;
  xmax += pad;
  ymin -= pad;
  ymax += pad;
  // renderFigure는 비율을 0.45~1.3으로 쓰므로 그 안에 들게 짧은 쪽을 넓힌다
  let w = xmax - xmin;
  let h = ymax - ymin;
  if (h / w < 0.45) {
    const nh = w * 0.45;
    ymin -= (nh - h) / 2;
    ymax += (nh - h) / 2;
    h = nh;
  } else if (h / w > 1.3) {
    const nw = h / 1.3;
    xmin -= (nw - w) / 2;
    xmax += (nw - w) / 2;
    w = nw;
  }
  return { spec: { kind: "geometry", view: { xmin, xmax, ymin, ymax }, aspect: h / w, points: pts2, items: [...items, ...extras] } };
}
