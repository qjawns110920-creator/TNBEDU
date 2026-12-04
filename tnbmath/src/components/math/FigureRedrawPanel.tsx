"use client";

import { useState } from "react";

// 원본 그림과 AI가 새로 그린 그림을 나란히 보여 준다.
// "새 그림 쓰기"를 켜야 학습지 인쇄·학생 앱에 새 그림이 쓰인다(기본은 원본).
export type RedrawStatus = "idle" | "drawing" | "done" | "error";

export default function FigureRedrawPanel({
  originalSrc,
  redrawSrc,
  status,
  error,
  useRedraw,
  onToggleUse,
  onRedraw,
}: {
  originalSrc: string;
  redrawSrc: string | null;
  status: RedrawStatus;
  error?: string | null;
  useRedraw: boolean;
  onToggleUse: (v: boolean) => void;
  onRedraw: (note?: string) => void;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const drawing = status === "drawing";

  function submitRedraw() {
    onRedraw(note.trim() || undefined);
    setNoteOpen(false);
    setNote("");
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <figure className={`rounded border p-2 ${!useRedraw ? "border-emerald-400 bg-emerald-50/30" : "border-gray-200"}`}>
          <figcaption className="text-xs text-gray-500 mb-1">원본{!useRedraw && " · 지금 쓰는 그림"}</figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={originalSrc} alt="원본 그림" className="max-h-56 mx-auto" loading="lazy" />
        </figure>
        <figure className={`rounded border p-2 ${useRedraw ? "border-emerald-400 bg-emerald-50/30" : "border-gray-200"}`}>
          <figcaption className="text-xs text-gray-500 mb-1">AI가 새로 그린 그림{useRedraw && " · 지금 쓰는 그림"}</figcaption>
          {drawing ? (
            <div className="h-40 flex items-center justify-center text-xs text-gray-400 animate-pulse">그리는 중… (30초~1분)</div>
          ) : redrawSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={redrawSrc} alt="새로 그린 그림" className="max-h-56 mx-auto bg-white" loading="lazy" />
          ) : (
            <div className="h-40 flex items-center justify-center text-xs text-center px-4 text-gray-400">
              {status === "error" ? <span className="text-red-500">{error || "그리지 못했어요"}</span> : "아직 새로 그린 그림이 없어요"}
            </div>
          )}
        </figure>
      </div>
      <div className="flex items-center gap-3 flex-wrap text-xs">
        <label className={`flex items-center gap-1.5 ${redrawSrc && !drawing ? "text-gray-700" : "text-gray-300"}`}>
          <input
            type="checkbox"
            checked={useRedraw}
            disabled={!redrawSrc || drawing}
            onChange={(e) => onToggleUse(e.target.checked)}
          />
          새 그림 쓰기 <span className="text-gray-400">(인쇄·학생 앱에 새 그림을 씀)</span>
        </label>
        <button
          onClick={() => setNoteOpen((v) => !v)}
          disabled={drawing}
          className="text-purple-700 hover:text-purple-900 disabled:opacity-40"
        >
          {redrawSrc ? "다시 그리기" : "AI로 새로 그리기"}
        </button>
      </div>
      {noteOpen && (
        <div className="flex gap-2 items-center">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitRedraw()}
            placeholder="고칠 점 한 줄(선택) 예: 점 P를 곡선 위로, y축 눈금 2 추가"
            className="flex-1 border border-gray-300 rounded-lg px-2 py-1 text-xs"
            maxLength={300}
            autoFocus
          />
          <button onClick={submitRedraw} className="px-3 py-1 rounded-lg bg-violet-700 text-white text-xs hover:bg-violet-800">
            그리기
          </button>
        </div>
      )}
    </div>
  );
}

// 브라우저에서 SVG 글자를 <img>로 띄우는 주소(<img>로 띄운 SVG는 스크립트가 돌지 않는다)
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
