// 해설강의 ▶ 버튼과 재생 창. 선생님이 영상을 붙인 문제에만 보인다(답을 낸 뒤).
import { useEffect, useState } from "react";
import { getLectures, lectureAsVideo, type Lecture } from "../lib/api";
import { FileMedia, YouTubeMedia, parseYouTubeId } from "./VideoMedia";

// 여러 문항의 해설강의를 한 번에 받는다(문항 id 목록이 바뀔 때만)
export function useLectures(itemIds: string[]) {
  const key = [...new Set(itemIds.filter(Boolean))].sort().join(",");
  const [lectures, setLectures] = useState<Record<string, Lecture>>({});
  useEffect(() => {
    if (!key) return;
    let off = false;
    getLectures(key.split(","))
      .then((d) => !off && setLectures(d.lectures))
      .catch(() => {}); // 해설강의는 덤이라 실패해도 화면은 그대로
    return () => {
      off = true;
    };
  }, [key]);
  return lectures;
}

export default function LectureButton({ lecture, label }: { lecture: Lecture | undefined; label: string }) {
  const [open, setOpen] = useState(false);
  if (!lecture) return null;
  const video = lectureAsVideo(lecture);
  const yt = video.provider === "youtube" || parseYouTubeId(video.url) !== null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${label} 해설강의 보기`}
        className="inline-flex items-center gap-1 rounded-lg bg-[#245B3E] px-2.5 py-1.5 text-xs font-semibold text-white"
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
        해설강의
        {lecture.progress?.completed && <span className="font-normal opacity-80">· 봤음</span>}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="해설강의" className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl bg-white p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-gray-900">해설강의</span>
              <span className="text-sm text-gray-500 truncate">{label}</span>
              <button onClick={() => setOpen(false)} aria-label="닫기" className="ml-auto px-2 text-2xl leading-none text-gray-400">
                ×
              </button>
            </div>
            {yt ? <YouTubeMedia video={video} /> : <FileMedia video={video} />}
          </div>
        </div>
      )}
    </>
  );
}
