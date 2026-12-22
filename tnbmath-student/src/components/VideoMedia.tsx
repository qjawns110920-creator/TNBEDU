import { useEffect, useRef } from "react";
import Hls from "hls.js";
import { updateWatchProgress, type StudentVideo } from "../lib/api";

// 영상 재생(유튜브·파일) + 시청 진도 자동 저장. 영상 강의 화면과 해설강의 창이 같이 쓴다
// 유튜브 URL에서 영상 ID 추출 (watch/youtu.be/embed/shorts 지원)
export function parseYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return u.pathname.slice(1).split("/")[0] || null;
    if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
      if (u.pathname === "/watch") return u.searchParams.get("v");
      const m = u.pathname.match(/^\/(embed|shorts|v)\/([^/?]+)/);
      if (m) return m[2];
    }
    return null;
  } catch {
    return null;
  }
}

// YouTube IFrame API 1회 로드
let ytApiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if ((window as any).YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      if (typeof prev === "function") prev();
      resolve();
    };
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

// 유튜브 임베드 재생 + 진도 자동 저장
export function YouTubeMedia({ video }: { video: StudentVideo }) {
  const mountRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const playerRef = useRef<any>(null);
  const videoId = parseYouTubeId(video.url);
  const resumeAt = video.progress?.positionSec ?? 0;

  useEffect(() => {
    if (!videoId) return;
    let interval: ReturnType<typeof setInterval> | undefined;
    let destroyed = false;

    const save = (completed?: boolean) => {
      const p = playerRef.current;
      if (!p?.getDuration) return;
      const dur = p.getDuration() || 0;
      const cur = p.getCurrentTime() || 0;
      const percent = dur ? Math.round((cur / dur) * 100) : 0;
      updateWatchProgress(video.id, {
        positionSec: Math.floor(cur),
        percent,
        completed,
      });
    };

    loadYouTubeApi().then(() => {
      if (destroyed || !mountRef.current) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const YT = (window as any).YT;
      playerRef.current = new YT.Player(mountRef.current, {
        videoId,
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onReady: () => {
            if (resumeAt > 0) playerRef.current.seekTo(resumeAt, true);
            interval = setInterval(() => {
              const p = playerRef.current;
              // 1 = PLAYING
              if (p?.getPlayerState && p.getPlayerState() === 1) save();
            }, 8000);
          },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          onStateChange: (e: any) => {
            if (e.data === 2) save(); // PAUSED
            else if (e.data === 0) save(true); // ENDED
          },
        },
      });
    });

    return () => {
      destroyed = true;
      if (interval) clearInterval(interval);
      save();
      const p = playerRef.current;
      if (p?.destroy) p.destroy();
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.id]);

  if (!videoId) {
    return (
      <div className="w-full aspect-video bg-black flex items-center justify-center text-gray-400 text-sm">
        유효하지 않은 유튜브 링크입니다.
      </div>
    );
  }

  return (
    <div className="w-full aspect-video bg-black">
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
}

// mp4 / HLS(.m3u8) 파일 재생 + 진도 자동 저장
export function FileMedia({ video }: { video: StudentVideo }) {
  const ref = useRef<HTMLVideoElement>(null);
  const lastSaved = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let hls: Hls | null = null;
    const isHls = video.url.includes(".m3u8");

    if (isHls && Hls.isSupported()) {
      hls = new Hls();
      hls.loadSource(video.url);
      hls.attachMedia(el);
    } else {
      el.src = video.url; // mp4 또는 Safari 네이티브 HLS
    }

    const resumeAt = video.progress?.positionSec ?? 0;
    const onLoaded = () => {
      if (resumeAt > 0 && resumeAt < (el.duration || Infinity)) {
        el.currentTime = resumeAt;
      }
    };
    const save = (completed?: boolean) => {
      const dur = el.duration || 0;
      const percent = dur ? Math.round((el.currentTime / dur) * 100) : 0;
      updateWatchProgress(video.id, {
        positionSec: Math.floor(el.currentTime),
        percent,
        completed,
      });
    };
    const onTime = () => {
      const now = Date.now();
      if (now - lastSaved.current > 8000) {
        lastSaved.current = now;
        save();
      }
    };
    const onPause = () => save();
    const onEnded = () => save(true);

    el.addEventListener("loadedmetadata", onLoaded);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);

    return () => {
      save();
      el.removeEventListener("loadedmetadata", onLoaded);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      if (hls) hls.destroy();
    };
  }, [video.id, video.url, video.progress?.positionSec]);

  return (
    <video
      ref={ref}
      controls
      controlsList="nodownload noplaybackrate"
      disablePictureInPicture
      onContextMenu={(e) => e.preventDefault()}
      playsInline
      className="w-full bg-black"
    />
  );
}

