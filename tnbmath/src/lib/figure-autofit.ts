// 브라우저 전용: 이미 저장된 문제 이미지(원본)에서 그림 위치를 자동으로 찾고, 그 영역을 JPEG로 잘라 낸다.
// '그림 다시 자르기' 창의 자동 맞추기와 '그림 일괄 점검'이 같이 쓴다(AI 호출 없음, figure-trim.ts의 픽셀 계산).

import { figureRows, inkRows, inkThreshold, locateFigure, trimOptionsForPage, trimOptionsFromText, type InkRows } from "./figure-trim";

// 이미지 안 비율(0~1)
export interface FitRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function pixels(img: HTMLImageElement): { data: Uint8ClampedArray; ink: InkRows; w: number; h: number } {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, c.width, c.height);
  // 회색으로 스캔된 원본도 바탕 밝기에 맞춰 잉크를 센다
  const ink = inkRows(px.data, px.width, px.height, inkThreshold(px.data, px.width, px.height));
  return { data: px.data, ink, w: c.width, h: c.height };
}

const optionsFor = (ink: InkRows, w: number) => trimOptionsFromText(ink) ?? trimOptionsForPage(w * 3);

// 문제 원본 이미지에서 그림(그래프·도형) 네모를 찾는다. 위아래로 뗄 글 줄이 없으면(그림을 구분 못 함) null
export function autoFitRect(img: HTMLImageElement): FitRect | null {
  if (!img.naturalWidth) return null;
  const { data, ink, w, h } = pixels(img);
  // 이미지 전체를 "AI 위치"로 주면 가장 큰 그림 덩어리를 찾아 위아래·양옆을 그림에 딱 맞춘다(업로드와 같은 방법)
  const { box } = locateFigure(data, w, h, optionsFor(ink, w), { top: 0, bottom: h, left: 0, right: w });
  if (!box) return null;
  return { x0: box.left / w, y0: box.top / h, x1: box.right / w, y1: box.bottom / h };
}

// 지금 저장된 그림 이미지 상태: 비었나, 위아래에 글 줄이 섞였나
export function inspectFigure(img: HTMLImageElement): { blank: boolean; hasText: boolean } {
  if (!img.naturalWidth) return { blank: true, hasText: false };
  const { ink, w, h } = pixels(img);
  const noise = Math.max(1, Math.round(w * 0.002));
  const inkRowsCount = ink.count.filter((n) => n > noise).length;
  if (inkRowsCount < Math.max(3, h * 0.02)) return { blank: true, hasText: false };
  const o = trimOptionsFromText(ink);
  if (!o) return { blank: false, hasText: false };
  const [t, b] = figureRows(ink, o);
  return { blank: false, hasText: t > 0 || b < h };
}

// 이미지의 rect 영역을 JPEG로(그림 저장 API에 그대로 보낼 모양)
export function cropImageRect(img: HTMLImageElement, rect: FitRect) {
  const x0 = Math.min(rect.x0, rect.x1) * img.naturalWidth;
  const y0 = Math.min(rect.y0, rect.y1) * img.naturalHeight;
  const w = Math.abs(rect.x1 - rect.x0) * img.naturalWidth;
  const h = Math.abs(rect.y1 - rect.y0) * img.naturalHeight;
  if (w < 10 || h < 10) return null;
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, x0, y0, w, h, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.9);
  return { base64: url.slice(url.indexOf(",") + 1), mime: "image/jpeg" as const, width: c.width, height: c.height };
}

// 이미지 주소를 불러온다
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("이미지를 불러오지 못했어요"));
    img.src = src;
  });
}
