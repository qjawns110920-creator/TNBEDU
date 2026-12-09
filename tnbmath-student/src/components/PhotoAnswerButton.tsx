import { useEffect, useRef, useState } from "react";
import { getPhotoReadsLeft, readAnswerPhoto, type PhotoFillResponse } from "../lib/api";

// "📷 사진으로 답 채우기": 휴대폰 카메라로 답 종이를 찍으면 답 칸을 채운다(제출은 학생이 확인한 뒤 따로).
// 사진 한 장을 긴 쪽으로 반씩(가운데 10%는 겹치게) 두 조각으로 나눠 보낸다.
// AI는 그림 한 장을 긴 변 약 1568px로 줄여 보므로, 나누면 조각마다 글씨가 약 2배 크게 보인다(π·분수·비 오인식 줄이기).
const MAX_SIDE = 1568;
const OVERLAP = 0.1;

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((ok, fail) => {
      const el = new Image();
      el.onload = () => ok(el);
      el.onerror = () => fail(new Error("사진을 열 수 없어요."));
      el.src = url;
    });
  } finally {
    // onload 뒤에는 이미 그림을 읽었으므로 주소를 풀어도 된다
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function crop(img: HTMLImageElement, sx: number, sy: number, sw: number, sh: number): string {
  const k = Math.min(1, MAX_SIDE / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.round(sw * k);
  c.height = Math.round(sh * k);
  c.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

async function photoPieces(file: File): Promise<string[]> {
  const img = await loadImage(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const half = 0.5 + OVERLAP / 2;
  if (h >= w) {
    const ph = Math.round(h * half);
    return [crop(img, 0, 0, w, ph), crop(img, 0, h - ph, w, ph)];
  }
  const pw = Math.round(w * half);
  return [crop(img, 0, 0, pw, h), crop(img, w - pw, 0, pw, h)];
}

export default function PhotoAnswerButton({ assignmentId, onResult }: { assignmentId: string; onResult: (r: PhotoFillResponse) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    getPhotoReadsLeft(assignmentId)
      .then((r) => setLeft(r.enabled ? r.left : null))
      .catch(() => setLeft(null));
  }, [assignmentId]);

  if (left === null) return null; // 쓸 수 없으면(키 없음·오류) 버튼을 숨긴다

  async function onPick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      const images = await photoPieces(file);
      const r = await readAnswerPhoto(assignmentId, images);
      setLeft(r.left);
      onResult(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "사진을 읽지 못했어요.");
      getPhotoReadsLeft(assignmentId)
        .then((r) => setLeft(r.left))
        .catch(() => {});
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm space-y-2">
      <button
        onClick={() => fileRef.current?.click()}
        disabled={busy || left <= 0}
        className="w-full py-3 rounded-xl border-2 border-[#245B3E] text-[#245B3E] font-semibold text-sm disabled:opacity-40"
        data-testid="photo-fill"
      >
        {busy ? "사진 읽는 중… (10초쯤 걸려요)" : left <= 0 ? "사진 읽기를 다 썼어요" : `📷 사진으로 답 채우기 (남은 횟수 ${left})`}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => onPick(e.target.files?.[0])}
        data-testid="photo-input"
      />
      <p className="text-xs text-gray-500 leading-relaxed">
        선생님이 준 <b>답안지</b>에 표시하거나, 빈 종이에 <b>1. ③&nbsp;&nbsp;2. 2√3</b>처럼 <b>번호와 답만</b> 또박또박 적고, 종이 전체가 나오게 찍어 주세요. 채운 답은 꼭 확인한 뒤 제출해요. 이미 적은 답은 바꾸지 않아요.
      </p>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}
