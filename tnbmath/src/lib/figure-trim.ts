// 잘라 낸 그림에서 "그림만" 남기고 딸려 온 문제 글 줄·선지 줄을 떼어 낸다(픽셀 계산만, AI 호출 없음).
// AI가 쪽 전체에서 짚은 그림 위치는 몇 % 빗나가서, 그림 위의 문제 글·아래의 선지가 같이 잘려 오곤 한다.
//
// 방법: 가로줄마다 검은 점(잉크) 수를 세어, 빈 줄로 나뉜 "덩어리"를 만든다.
//  1) 가장 키가 큰 덩어리 = 그림 본체(축·곡선·도형은 이어져 있어 키가 크다).
//  2) 본체에서 위·아래로 한 덩어리씩 넓혀 가며 붙일지 정한다.
//     - 바로 붙어 있으면(작은 빈칸) 그림의 일부: 'O', 'y', 꼭짓점 이름, x축 눈금 숫자 등
//     - 키가 큰 덩어리면 그림의 다른 부분
//     - 폭이 아주 좁은 이름표('y' 하나 등)는 조금 더 떨어져 있어도 붙인다
//     - 그 밖의 얇은 줄이 큰 빈칸 너머에 있으면 = 문제 글 / 선지 → 거기서 멈추고 그 너머는 모두 버린다
//  3) 남은 줄들의 잉크 좌우 끝에 맞춰 양옆 빈 여백도 줄인다.
//  글 줄만 있고 그림 본체가 없으면(표가 낮은 경우 등) 아무것도 떼지 않는다.

export interface InkRows {
  count: number[]; // 가로줄마다 잉크 점 수
  left: number[]; // 그 줄 잉크의 가장 왼쪽 x(없으면 -1)
  right: number[]; // 가장 오른쪽 x(없으면 -1)
  width: number;
}

export interface TrimOptions {
  lineMaxH: number; // 글 한 줄로 볼 수 있는 최대 높이(px)
  minGap: number; // 덩어리를 나누는 빈 줄 최소 높이(px)
  attachGap: number; // 이보다 가까운 덩어리는 그림에 붙은 것으로 본다(px)
}

interface Seg {
  top: number;
  bottom: number; // 포함
  left: number;
  right: number;
}

const noiseOf = (width: number) => Math.max(1, Math.round(width * 0.002));

function segments(ink: InkRows, minGap: number): Seg[] {
  const noise = noiseOf(ink.width);
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  let blank = 0;
  for (let y = 0; y < ink.count.length; y++) {
    if (ink.count[y] > noise) {
      if (cur && blank < minGap) {
        cur.bottom = y;
      } else {
        cur = { top: y, bottom: y, left: Infinity, right: -1 };
        segs.push(cur);
      }
      cur.left = Math.min(cur.left, ink.left[y]);
      cur.right = Math.max(cur.right, ink.right[y]);
      blank = 0;
    } else {
      blank++;
    }
  }
  return segs;
}

const height = (s: Seg) => s.bottom - s.top + 1;
const spread = (s: Seg, w: number) => (s.right - s.left + 1) / w;

// 본체(core)에서 위·아래로 그림에 속한 덩어리까지 넓힌 [첫 덩어리, 끝 덩어리] 번호
// 붙이는 규칙(원장님 사진: 문제 글 줄이 그림에 가까워 붙고 → 글 줄끼리 줄줄이 붙고 → 맨 위 제목 띠까지 붙던 문제를 막음)
//  - 그림의 다른 부분(키 큰 덩어리)은 너무 멀지 않으면 붙인다
//  - 얇은 덩어리(이름표·눈금 줄)는 "그림 바로 옆"(지금 끝이 키 큰 덩어리)일 때만, 그리고 그림 폭 안에 있을 때만 붙인다
//    → 그림보다 넓게 뻗은 문제 글 줄은 안 붙고, 얇은 줄에서 얇은 줄로 줄줄이 붙지도 않는다
function grow(all: Seg[], core: number, o: TrimOptions, width: number): [number, number] {
  let left = all[core].left;
  let right = all[core].right;
  const slack = width * 0.1;
  const tall = (s: Seg) => height(s) > o.lineMaxH;
  const within = (s: Seg) => s.left >= left - slack && s.right <= right + slack;
  const belongs = (s: Seg, gap: number, from: Seg) =>
    (tall(s) && gap < o.attachGap * 4) || // 그림의 다른 부분
    (tall(from) && gap < o.attachGap && within(s)) || // 그림에 바로 붙은 이름표·눈금 줄
    (tall(from) && spread(s, width) < 0.12 && gap < o.attachGap * 2); // 좁은 이름표('y' 하나 등)
  const take = (s: Seg) => {
    if (!tall(s)) return;
    left = Math.min(left, s.left);
    right = Math.max(right, s.right);
  };
  let a = core;
  while (a > 0 && belongs(all[a - 1], all[a].top - all[a - 1].bottom - 1, all[a])) take(all[--a]);
  let b = core;
  while (b < all.length - 1 && belongs(all[b + 1], all[b + 1].top - all[b].bottom - 1, all[b])) take(all[++b]);
  return [a, b];
}

// AI가 짚은 그림 위치가 위·아래로 빗나가 그림 일부가 잘리는 경우를 위해, 더 넓은 범위(문제 전체 높이)에서
// AI 위치 [hintTop, hintBottom)과 겹치는 그림 본체를 찾아 통째로 돌려준다. 못 찾으면 null.
export function figureRowsAround(ink: InkRows, o: TrimOptions, hintTop: number, hintBottom: number): [number, number] | null {
  const all = segments(ink, o.minGap);
  let core = -1;
  all.forEach((s, i) => {
    if (height(s) <= o.lineMaxH || s.bottom < hintTop || s.top >= hintBottom) return;
    if (core < 0 || height(s) > height(all[core])) core = i;
  });
  if (core < 0) return null;
  const [a, b] = grow(all, core, o, ink.width);
  const pad = Math.max(2, Math.round(o.minGap / 2));
  return [Math.max(0, all[a].top - pad), Math.min(ink.count.length, all[b].bottom + 1 + pad)];
}

// AI 위치 주변을 넓게 보고 그림만 남길 네모. 못 찾으면 null
export function figureBoundsAround(ink: InkRows, o: TrimOptions, hintTop: number, hintBottom: number) {
  const rows = figureRowsAround(ink, o, hintTop, hintBottom);
  if (!rows) return null;
  const [left, right] = figureCols(ink, rows[0], rows[1], Math.max(4, Math.round(o.minGap)));
  return { top: rows[0], bottom: rows[1], left, right };
}

// 남길 세로 범위 [top, bottom)을 돌려준다. 뗄 것이 없으면 [0, 높이]
export function figureRows(ink: InkRows, o: TrimOptions): [number, number] {
  const all = segments(ink, o.minGap);
  const full: [number, number] = [0, ink.count.length];
  if (all.length < 2) return full;
  let core = 0;
  all.forEach((s, i) => {
    if (height(s) > height(all[core])) core = i;
  });
  if (height(all[core]) <= o.lineMaxH) return full; // 그림 본체가 없으면 그대로

  const [a, b] = grow(all, core, o, ink.width);
  if (a === 0 && b === all.length - 1) return full;
  const pad = Math.max(2, Math.round(o.minGap / 2));
  // 뗀 쪽만 줄인다(떼지 않은 쪽은 원래 여백 유지)
  const top = a > 0 ? Math.max(0, all[a].top - pad) : 0;
  const bottom = b < all.length - 1 ? Math.min(ink.count.length, all[b].bottom + 1 + pad) : ink.count.length;
  return [top, bottom];
}

// 세로 범위 [top, bottom) 안 잉크의 좌우 끝 [left, right)(+여백). 잉크가 없으면 전체 폭
export function figureCols(ink: InkRows, top: number, bottom: number, pad: number): [number, number] {
  const noise = noiseOf(ink.width);
  let l = Infinity;
  let r = -1;
  for (let y = top; y < bottom; y++) {
    if (ink.count[y] <= noise) continue;
    l = Math.min(l, ink.left[y]);
    r = Math.max(r, ink.right[y]);
  }
  if (r < 0) return [0, ink.width];
  return [Math.max(0, l - pad), Math.min(ink.width, r + 1 + pad)];
}

// 그림만 남길 네모 {top,bottom,left,right}(px, bottom/right 미포함)
export function figureBounds(ink: InkRows, o: TrimOptions) {
  const [top, bottom] = figureRows(ink, o);
  const [left, right] = figureCols(ink, top, bottom, Math.max(4, Math.round(o.minGap)));
  return { top, bottom, left, right };
}

// 쪽 높이(px)에 맞춘 기본 기준값(문제지 한 쪽 = 그 높이일 때)
export function trimOptionsForPage(pageH: number): TrimOptions {
  return {
    lineMaxH: pageH * 0.035,
    minGap: Math.max(3, pageH * 0.005),
    attachGap: Math.max(6, pageH * 0.009),
  };
}

// 쪽 높이를 모를 때(이미 잘라 둔 문제 이미지): 이미지 안 글 줄의 높이를 재서 기준값을 정한다.
// 쪽 기준값(trimOptionsForPage)은 글 줄 높이의 약 2.8배 / 0.4배 / 0.75배와 같다(약 10pt 시험지 기준).
export function trimOptionsFromText(ink: InkRows): TrimOptions | null {
  const lines = segments(ink, 3)
    .filter((s) => spread(s, ink.width) >= 0.3)
    .map(height)
    .filter((h) => h >= 6)
    .sort((x, y) => x - y);
  if (!lines.length) return null;
  const line = lines[Math.floor((lines.length - 1) / 2)]; // 글 줄이 그림보다 많지 않아도 작은 쪽을 고른다
  return { lineMaxH: line * 2.8, minGap: Math.max(3, line * 0.4), attachGap: Math.max(6, line * 0.75) };
}

// 쪽 바탕 밝기에 맞춘 "잉크" 기준. 흰 종이는 170, 회색으로 스캔된 종이는 바탕보다 70 어두운 것만 잉크로 본다.
// 바탕 = 점을 고르게 뽑아 밝은 쪽 80% 지점의 밝기(글·그림 잉크는 보통 20%도 안 된다)
export function inkThreshold(data: Uint8ClampedArray, width: number, h: number): number {
  const total = width * h;
  if (!total) return 170;
  const step = Math.max(1, Math.floor(total / 20000));
  const hist = new Array(256).fill(0);
  let n = 0;
  for (let k = 0; k < total; k += step) {
    const i = k * 4;
    hist[Math.round((data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10)]++;
    n++;
  }
  let below = 0;
  let bg = 255;
  for (let v = 0; v < 256; v++) {
    below += hist[v];
    if (below >= n * 0.8) {
      bg = v;
      break;
    }
  }
  return Math.max(40, Math.min(170, bg - 70));
}

// 이미지 픽셀(RGBA)에서 가로줄별 잉크 정보를 센다
export function inkRows(data: Uint8ClampedArray, width: number, h: number, dark = 170): InkRows {
  const count: number[] = new Array(h).fill(0);
  const left: number[] = new Array(h).fill(-1);
  const right: number[] = new Array(h).fill(-1);
  for (let y = 0; y < h; y++) {
    let n = 0;
    let l = -1;
    let r = -1;
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const i = row + x * 4;
      const g = (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10;
      if (g < dark) {
        n++;
        if (l < 0) l = x;
        r = x;
      }
    }
    count[y] = n;
    left[y] = l;
    right[y] = r;
  }
  return { count, left, right, width };
}

// ───────────────────────── 픽셀 우선 그림 찾기 ─────────────────────────
// 문제 영역 전체(px)에서 그림 덩어리를 픽셀로 직접 찾는다. AI가 짚은 그림 위치(hint)는 "어느 덩어리인지" 고르는
// 참고로만 쓰고, 덩어리는 통째로 잡는다(AI 위치가 빗나가도 잘리지 않게). 애매하면 이유(issues)를 붙인다.

export type FigureIssue =
  | "not_found" // AI는 그림이 있다는데 픽셀로 그림 덩어리를 못 찾음
  | "moved" // AI 위치와 많이 달라 자동으로 고침
  | "edge" // 문제 영역 끝에 닿음(그림이 더 이어질 수 있음)
  | "ai_missed" // AI는 그림 없다는데 그림 크기의 큰 덩어리가 있어 자동으로 넣음
  | "ai_maybe"; // AI는 그림 없다는데 그림일 수도 있는 덩어리가 있음(넣지는 않음)

export const FIGURE_ISSUE_TEXT: Record<FigureIssue, string> = {
  not_found: "그림을 자동으로 못 찾음",
  moved: "AI가 짚은 위치와 달라 자동으로 고침",
  edge: "그림이 문제 영역 끝에 닿음(잘렸을 수 있음)",
  ai_missed: "AI가 놓친 그림을 자동으로 넣음",
  ai_maybe: "그림이 있는 것 같아요(AI가 놓침)",
};

export interface PxBox {
  top: number;
  bottom: number; // 미포함
  left: number;
  right: number; // 미포함
}

// [top,bottom) 줄 안에서 세로 잉크가 있는 가로 구간들(빈 세로줄이 gap 이상이면 나눔)
function colSegments(data: Uint8ClampedArray, width: number, top: number, bottom: number, gap: number, dark = 170) {
  const has: boolean[] = new Array(width).fill(false);
  for (let y = top; y < bottom; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (has[x]) continue;
      const i = row + x * 4;
      if ((data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10 < dark) has[x] = true;
    }
  }
  const segs: [number, number][] = [];
  let start = -1;
  let blank = 0;
  for (let x = 0; x < width; x++) {
    if (has[x]) {
      if (start < 0 || blank >= gap) segs.push([x, x]);
      segs[segs.length - 1][1] = x;
      start = x;
      blank = 0;
    } else blank++;
  }
  return segs;
}

// 덩어리가 사실 줄 간격이 좁은 글 줄 묶음인가: 빈 줄(한 줄이라도)로 나눠 보면 모두 글 한 줄 높이 이하로 3개 이상 쪼개진다.
// 그림은 축·변·세로선이 위아래를 잇고 있어 이렇게 쪼개지지 않는다.
function textBlock(ink: InkRows, s: Seg, o: TrimOptions): boolean {
  const noise = noiseOf(ink.width);
  let pieces = 0;
  let run = 0;
  for (let y = s.top; y <= s.bottom + 1; y++) {
    if (y <= s.bottom && ink.count[y] > noise) run++;
    else if (run > 0) {
      if (run > o.lineMaxH) return false;
      pieces++;
      run = 0;
    }
  }
  return pieces >= 3;
}

// 덩어리가 "테두리·세로 막대에 묶인 글"인가(원장님 사진: 조건 (가)(나) 네모 칸, <보기> 칸, 문제 번호 옆 세로 막대).
// 곧은 세로선(글 줄 2개 넘게 이어짐)과 곧은 가로선(글 줄 높이 6배 넘게 이어짐)을 지우고 다시 보면,
// 글은 글 줄 높이 정도의 줄들로 2개 이상 쪼개지고, 그림(곡선·빗변·도형)은 위아래로 이어진 채 남는다.
function framedText(data: Uint8ClampedArray, width: number, dark: number, s: Seg, line: number, o: TrimOptions): boolean {
  const l = Math.max(0, s.left);
  const r = Math.min(width - 1, s.right);
  const h = height(s);
  const w = r - l + 1;
  if (w <= 0 || h <= 0) return false;
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((s.top + y) * width + l + x) * 4;
      if ((data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10 < dark) on[y * w + x] = 1;
    }
  const off = new Uint8Array(w * h);
  const vMin = Math.max(8, Math.round(line * 2.2));
  for (let x = 0; x < w; x++) {
    let start = 0;
    for (let y = 0; y <= h; y++) {
      if (y < h && on[y * w + x]) continue;
      if (y - start >= vMin) for (let k = start; k < y; k++) off[k * w + x] = 1;
      start = y + 1;
    }
  }
  const hMin = Math.max(20, Math.round(line * 6));
  for (let y = 0; y < h; y++) {
    let start = 0;
    for (let x = 0; x <= w; x++) {
      if (x < w && on[y * w + x]) continue;
      if (x - start >= hMin) for (let k = start; k < x; k++) off[y * w + k] = 1;
      start = x + 1;
    }
  }
  const noise = Math.max(1, Math.round(w * 0.002));
  const runs: number[] = [];
  let run = 0;
  for (let y = 0; y <= h; y++) {
    let n = 0;
    if (y < h) for (let x = 0; x < w; x++) if (on[y * w + x] && !off[y * w + x]) n++;
    if (n > noise) run++;
    else if (run > 0) {
      runs.push(run);
      run = 0;
    }
  }
  if (runs.length < 2) return false;
  // 큰 문제 번호(04)·적분 기호(∫ 위아래 끝값)가 있는 줄은 글 줄 2~3개 높이라, 그 덩어리의 보통 줄 높이 3배까지는 글로 본다.
  // 그림(곡선·빗변)은 선을 지워도 그보다 훨씬 길게 이어진다.
  const med = [...runs].sort((x, y) => x - y)[Math.floor((runs.length - 1) / 2)];
  const limit = Math.max(o.lineMaxH, med * 3);
  return runs.every((x) => x <= limit);
}

// 덩어리 상자 안 잉크 비율이 절반을 넘으면 "칠해진 상자"(제목 띠 등)
function filled(ink: InkRows, s: Seg): boolean {
  let n = 0;
  for (let y = s.top; y <= s.bottom; y++) n += ink.count[y];
  return n > height(s) * (s.right - s.left + 1) * 0.5;
}

export function locateFigure(
  data: Uint8ClampedArray,
  width: number,
  h: number,
  o: TrimOptions,
  aiHint: PxBox | null
): { box: PxBox | null; issues: FigureIssue[]; touch?: { top: boolean; bottom: boolean } } {
  const dark = inkThreshold(data, width, h);
  const ink = inkRows(data, width, h, dark);
  const all = segments(ink, o.minGap);
  const tall = (s: Seg, k = 1) => height(s) > o.lineMaxH * k;
  let core = -1;
  const issues: FigureIssue[] = [];
  let hint: PxBox;
  if (aiHint) {
    hint = aiHint;
    // AI 위치와 겹치는 것 중 가장 큰 덩어리, 없으면 가장 가까운 큰 덩어리
    all.forEach((s, i) => {
      if (!tall(s) || s.bottom < aiHint.top || s.top >= aiHint.bottom) return;
      if (core < 0 || height(s) > height(all[core])) core = i;
    });
    if (core < 0) {
      let best = Infinity;
      all.forEach((s, i) => {
        if (!tall(s)) return;
        const d = s.top >= aiHint.bottom ? s.top - aiHint.bottom : aiHint.top - s.bottom;
        if (d < best) {
          best = d;
          core = i;
        }
      });
      if (core >= 0) issues.push("moved");
    }
    if (core < 0) return { box: null, issues: ["not_found"] };
  } else {
    // AI는 그림이 없다고 함: 이 영역 글 한 줄 높이의 4배가 넘고 글 줄 묶음이 아닌 덩어리면 그림으로 자동으로 넣는다
    // (2cm쯤 되는 작은 그림도 잡히게). 그보다 작아도 꽤 크면 알려만 준다.
    // 안이 꽉 칠해진 덩어리(제목 띠·색 상자)는 그림 후보에서 뺀다. 그림은 선이라 상자 안이 대부분 비어 있다.
    all.forEach((s, i) => {
      if (filled(ink, s)) return;
      if (core < 0 || height(s) > height(all[core])) core = i;
    });
    if (core < 0) return { box: null, issues: [] };
    const c = all[core];
    const lines = all.filter((s) => !tall(s)).map(height).sort((x, y) => x - y);
    const line = lines.length ? lines[Math.floor((lines.length - 1) / 2)] : o.lineMaxH / 2.8;
    // 테두리·세로 막대에 묶인 글(조건 칸, <보기> 칸)은 그림이 아니다 → 넣지도, 알리지도 않는다
    if (tall(c) && framedText(data, width, dark, c, line, o)) return { box: null, issues: [] };
    const figureSized = tall(c) && height(c) > line * 4 && !textBlock(ink, c, o);
    if (!figureSized) return { box: null, issues: tall(c, 1.8) ? ["ai_maybe"] : [] };
    issues.push("ai_missed");
    hint = { top: c.top, bottom: c.bottom + 1, left: 0, right: width };
  }

  const [a, b] = grow(all, core, o, ink.width);
  const pad = Math.max(2, Math.round(o.minGap / 2));
  const top = Math.max(0, all[a].top - pad);
  const bottom = Math.min(h, all[b].bottom + 1 + pad);

  // 가로: 그림 줄 안의 잉크 구간 중 AI 위치와 겹치는 구간만(옆에 붙은 문제 글 기둥은 뺀다). 구간은 통째로.
  const cols = colSegments(data, width, top, bottom, Math.max(8, Math.round(o.attachGap * 1.5)), dark);
  let picked = cols.filter(([l, r]) => r >= hint.left && l < hint.right);
  if (!picked.length) picked = cols;
  const left = Math.max(0, Math.min(...picked.map((c) => c[0])) - pad * 2);
  const right = Math.min(width, Math.max(...picked.map((c) => c[1])) + 1 + pad * 2);

  const overlap = Math.max(0, Math.min(bottom, hint.bottom) - Math.max(top, hint.top));
  // AI 위치와 세로로 거의 안 겹치면 "자동으로 고침" 표시(AI 위치가 그림 안에 다 들어 있으면 고친 게 아니라 넓힌 것)
  const hintH = Math.max(1, Math.min(hint.bottom, h) - Math.max(hint.top, 0));
  if (!issues.includes("moved") && !issues.includes("ai_missed") && overlap < Math.min(bottom - top, hintH) * 0.5)
    issues.push("moved");
  const touch = { top: all[a].top <= 1, bottom: all[b].bottom >= h - 2 };
  if (touch.top || touch.bottom) issues.push("edge");
  return { box: { top, bottom, left, right }, issues, touch };
}
