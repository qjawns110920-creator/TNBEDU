"use client";

// 채점 줄의 ▶ 버튼: 해설강의가 있으면 진한 색(누르면 재생), 없으면 흐린 색(누르면 붙이기 창)
import { useCallback, useEffect, useState } from "react";
import LectureDialog from "@/components/lecture/LectureDialog";

export default function LectureButton({
  problemId,
  has,
  title,
  onChanged,
  watched,
}: {
  problemId: string;
  has: boolean;
  title: string;
  onChanged: (videoId: string | null) => void;
  watched?: { percent: number; completed: boolean }; // 그 학생의 시청 기록(있으면 버튼 아래 작게)
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={has ? `${title} 해설강의 보기` : `${title} 해설강의 넣기`}
        title={has ? "해설강의 보기" : "해설강의 넣기"}
        data-has-lecture={has ? "1" : "0"}
        className={`w-9 h-9 shrink-0 rounded-lg border flex items-center justify-center ${
          has ? "border-sky-500 bg-sky-500 text-white hover:bg-sky-600" : "border-gray-200 text-gray-300 hover:text-sky-500 hover:border-sky-300"
        }`}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
      </button>
      {has && watched && (
        <span className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] text-sky-700" title="이 학생의 해설강의 시청 기록">
          {watched.completed ? "봤음" : `${watched.percent}%`}
        </span>
      )}
      {open && <LectureDialog problemId={problemId} title={title} onClose={() => setOpen(false)} onChanged={onChanged} />}
    </span>
  );
}

// 여러 문제의 ▶ 색: 문제 id → 영상 id. 붙이거나 빼면 set으로 바로 고친다. version을 올리면 다시 받는다
export function useLectureFlags(problemIds: string[], version = 0, studentId?: string) {
  const key = [...new Set(problemIds)].sort().join(",");
  const [flags, setFlags] = useState<Record<string, string>>({});
  const [watched, setWatched] = useState<Record<string, { percent: number; completed: boolean }>>({});
  useEffect(() => {
    if (!key) return;
    let off = false;
    fetch(`/api/math-problems/lectures?ids=${encodeURIComponent(key)}${studentId ? `&student=${encodeURIComponent(studentId)}` : ""}`)
      .then((r) => (r.ok ? r.json() : { flags: {} }))
      .then((d) => {
        if (off) return;
        if (d.watched) setWatched(d.watched);
        const ids = key.split(",");
        // 이번에 물어본 문제는 받은 값으로 바꾼다(빠진 영상도 반영)
        setFlags((f) => {
          const n = { ...f };
          for (const id of ids) delete n[id];
          return { ...n, ...d.flags };
        });
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [key, version, studentId]);
  const set = useCallback(
    (problemId: string, videoId: string | null) =>
      setFlags((f) => {
        const n = { ...f };
        if (videoId) n[problemId] = videoId;
        else delete n[problemId];
        return n;
      }),
    []
  );
  // 문제 id → 그 학생의 시청 기록
  const watchedOf = (problemId: string) => (flags[problemId] ? watched[flags[problemId]] : undefined);
  return { flags, set, watchedOf };
}
