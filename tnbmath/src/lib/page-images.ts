// 브라우저 전용: 업로드한 PDF/이미지를 쪽 단위 캔버스로 만들고, 쪽 안의 영역을 잘라 JPEG로.
// (서버로는 쪽 이미지를 한 장씩 보내 인식 → 큰 교재도 뒤쪽 문제가 잘리지 않음)

import { figureBounds, figureBoundsAround, inkRows, trimOptionsForPage } from "./figure-trim";

const PAGE_WIDTH = 1600; // 인식용 쪽 이미지 폭(px). 수식 판독에 충분하면서 요청 크기는 작게.

export interface PageCanvas {
  page: number; // 1부터
  canvas: HTMLCanvasElement;
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

async function imageFileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PAGE_WIDTH / bitmap.width) || 1;
  const c = canvasOf(bitmap.width * scale, bitmap.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return c;
}

// PDF 쪽 수와, 쪽 번호 → 캔버스 렌더 함수를 돌려준다(쪽마다 필요할 때 렌더 → 메모리 절약)
export async function openPages(
  file: File
): Promise<{ count: number; render: (page: number) => Promise<HTMLCanvasElement> }> {
  if (file.type !== "application/pdf") {
    const canvas = await imageFileToCanvas(file);
    return { count: 1, render: async () => canvas };
  }
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  return {
    count: doc.numPages,
    render: async (n: number) => {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PAGE_WIDTH / base.width });
      const c = canvasOf(viewport.width, viewport.height);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      // intent "print": 화면용 렌더는 requestAnimationFrame으로 나눠 그려서, 탭이 가려지면(다른 탭으로 이동)
      // 브라우저가 rAF를 멈춰 업로드가 멈춘다. 인쇄용 렌더는 rAF 없이 끝까지 그린다.
      await page.render({ canvasContext: ctx, viewport, intent: "print" }).promise;
      page.cleanup();
      return c;
    },
  };
}

export interface EncodedImage {
  base64: string; // data: 접두어 없음
  mime: "image/jpeg";
  width: number;
  height: number;
}

function encode(c: HTMLCanvasElement, quality: number): EncodedImage {
  const url = c.toDataURL("image/jpeg", quality);
  return { base64: url.slice(url.indexOf(",") + 1), mime: "image/jpeg", width: c.width, height: c.height };
}

export function pageToJpeg(c: HTMLCanvasElement): EncodedImage {
  return encode(c, 0.85);
}

/**
 * 쪽 캔버스에서 box(0~1 비율 [x0,y0,x1,y1]) 영역을 여유(pad, 비율)를 두고 잘라 JPEG로.
 * 모델이 준 좌표가 조금 빗나가도 내용이 잘리지 않게 여유를 준다.
 */
export function cropToJpeg(
  c: HTMLCanvasElement,
  box: [number, number, number, number],
  pad = 0.015,
  maxWidth = 1200,
  trimText = false, // 그림 자르기: 그림만 남기고 딸려 온 문제 글·선지 줄을 뗀다(figure-trim.ts)
  searchBox?: [number, number, number, number] | null // 그림 자르기: 문제 전체 위치(그림이 위아래로 잘렸으면 이 안에서 찾아 넓힘)
): EncodedImage {
  const [x0, y0, x1, y1] = box;
  let left = Math.max(0, (x0 - pad) * c.width);
  let top = Math.max(0, (y0 - pad) * c.height);
  let right = Math.min(c.width, (x1 + pad) * c.width);
  let bottom = Math.min(c.height, (y1 + pad) * c.height);
  // AI가 짚은 그림 위치가 위·아래로 빗나가 그림 일부만 잡혔으면, 문제 전체 높이(위아래 최대 20%)에서
  // 그 위치와 겹치는 그림 본체를 통째로 찾는다
  if (trimText && searchBox && bottom - top > 4 && right - left > 4) {
    try {
      const sTop = Math.round(Math.max(0, Math.min(top, (searchBox[1] - pad) * c.height), top - 0.2 * c.height));
      const sBottom = Math.round(
        Math.min(c.height, Math.max(bottom, (searchBox[3] + pad) * c.height), bottom + 0.2 * c.height)
      );
      let l0 = Math.round(left);
      const px = c.getContext("2d")!.getImageData(l0, sTop, Math.round(right - left), sBottom - sTop);
      let b = figureBoundsAround(
        inkRows(px.data, px.width, px.height),
        trimOptionsForPage(c.height),
        Math.round(top) - sTop,
        Math.round(bottom) - sTop
      );
      if (!b) {
        // AI가 짚은 곳에 그림이 없음(빈칸을 짚음) → 문제 전체 영역에서 그림 본체를 찾는다.
        // 그대로 두면 빈 그림이 저장된다.
        l0 = Math.round(Math.max(0, Math.min(left, (searchBox[0] - pad) * c.width)));
        const r0 = Math.round(Math.min(c.width, Math.max(right, (searchBox[2] + pad) * c.width)));
        const px2 = c.getContext("2d")!.getImageData(l0, sTop, r0 - l0, sBottom - sTop);
        b = figureBoundsAround(
          inkRows(px2.data, px2.width, px2.height),
          trimOptionsForPage(c.height),
          Math.round(Math.max(0, searchBox[1] * c.height - sTop)),
          Math.round(Math.min(sBottom, searchBox[3] * c.height) - sTop)
        );
      }
      if (b) {
        left = l0 + b.left;
        right = l0 + b.right;
        top = sTop + b.top;
        bottom = sTop + b.bottom;
        trimText = false; // 이미 찾음
      }
    } catch {
      // 못 읽으면 아래 기본 방식
    }
  }
  if (trimText && bottom - top > 4 && right - left > 4) {
    try {
      const px = c
        .getContext("2d")!
        .getImageData(Math.round(left), Math.round(top), Math.round(right - left), Math.round(bottom - top));
      // 그래프 본체만 남기고 위·아래 문제 글·선지 줄과 양옆 빈 여백을 뗀다
      const b = figureBounds(inkRows(px.data, px.width, px.height), trimOptionsForPage(c.height));
      const l0 = Math.round(left);
      const t0 = Math.round(top);
      left = l0 + b.left;
      right = l0 + b.right;
      bottom = t0 + b.bottom;
      top = t0 + b.top;
    } catch {
      // 픽셀을 못 읽으면(브라우저 제한 등) 그대로 자른다
    }
  }
  const w = Math.max(1, right - left);
  const h = Math.max(1, bottom - top);
  const scale = Math.min(1, maxWidth / w);
  const out = canvasOf(w * scale, h * scale);
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(c, left, top, w, h, 0, 0, out.width, out.height);
  return encode(out, 0.9);
}
