"use client";

// 해설강의 재생: 유튜브는 youtube-nocookie 임베드, 올린 파일(R2·주소)은 <video>
import { youtubeId } from "@/lib/lecture-video";

export interface Lecture {
  videoId: string;
  title: string;
  provider: string; // youtube | r2 | url
  url: string;
}

export default function LecturePlayer({ lecture }: { lecture: Lecture }) {
  const yt = lecture.provider === "youtube" || youtubeId(lecture.url) ? youtubeId(lecture.url) : null;
  return (
    <div className="w-full aspect-video bg-black rounded-lg overflow-hidden" data-testid="lecture-player">
      {yt ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${yt}?rel=0&modestbranding=1`}
          title={lecture.title}
          className="w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <video src={lecture.url} controls playsInline preload="metadata" className="w-full h-full" />
      )}
    </div>
  );
}
