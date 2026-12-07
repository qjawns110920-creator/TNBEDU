// 잘라 낸 그림 가장자리에 딸려 온 "문제 글 줄"을 찾아 떼어 낸다(픽셀 계산만, AI 호출 없음).
// AI가 쪽 전체에서 짚은 그림 위치는 몇 % 빗나가서, 그림 바로 위의 문제 글 한두 줄이 같이 잘려 오곤 한다.
//
// 방법: 가로줄마다 검은 점(잉크) 수를 세어, 빈 줄로 나뉜 "덩어리"를 만든다.
//  - 위쪽 가장자리 덩어리가 얇고(글자 한 줄 높이 이하) 가로로 넓게 퍼져 있으면 글 줄로 보고 뗀다.
//    (그래프 위의 "y" 같은 짧은 이름표는 폭이 좁아 남는다)
//  - 아래쪽은 x축 눈금 숫자 줄을 잘못 떼지 않게 더 엄격하게: 아주 넓고, 그림과 간격이 클 때만.
//  - 떼고 나서 남는 것 중에 글 줄보다 큰 덩어리(진짜 그림)가 없으면 아무것도 떼지 않는다.

export interface InkRows {
  count: number[]; // 가로줄마다 잉크 점 수
  left: number[]; // 그 줄 잉크의 가장 왼쪽 x(없으면 -1)
  right: number[]; // 가장 오른쪽 x(없으면 -1)
  width: number;
}

export interface TrimOptions {
  lineMaxH: number; // 글 한 줄로 볼 수 있는 최대 높이(px)
  minGap: number; // 덩어리를 나누는 빈 줄 최소 높이(px)
  bottomGap: number; // 아래쪽 글 줄을 뗄 때 필요한 간격(px)
}

interface Seg {
  top: number;
  bottom: number; // 포함
  left: number;
  right: number;
}

function segments(ink: InkRows, minGap: number): Seg[] {
  const noise = Math.max(1, Math.round(ink.width * 0.002));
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

// 남길 세로 범위 [top, bottom)을 돌려준다. 뗄 것이 없으면 [0, 높이]
export function figureRows(ink: InkRows, o: TrimOptions): [number, number] {
  const all = segments(ink, o.minGap);
  const full: [number, number] = [0, ink.count.length];
  if (all.length < 2) return full;
  let a = 0;
  let b = all.length - 1;
  while (a < b && height(all[a]) <= o.lineMaxH && spread(all[a], ink.width) >= 0.25) a++;
  while (
    b > a &&
    height(all[b]) <= o.lineMaxH &&
    spread(all[b], ink.width) >= 0.6 &&
    all[b].top - all[b - 1].bottom - 1 >= o.bottomGap
  )
    b--;
  const kept = all.slice(a, b + 1);
  if (!kept.some((s) => height(s) > o.lineMaxH)) return full; // 진짜 그림이 안 남으면 그대로
  if (a === 0 && b === all.length - 1) return full;
  const pad = Math.max(2, Math.round(o.minGap / 2));
  return [Math.max(0, all[a].top - pad), Math.min(ink.count.length, all[b].bottom + 1 + pad)];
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
