"use client";

// 문제 하나의 해설강의 창: 있으면 재생(바꾸기·빼기), 없으면 붙이기.
// 붙이기 방법 세 가지: 유튜브 링크 / mp4 파일 올리기(R2) / 이미 올린 영상 고르기
// 서버: /api/math-problems/[id]/lecture, /api/math-problems/lectures?videos=1, /api/videos/upload-url
import { useEffect, useState } from "react";
import LecturePlayer, { type Lecture } from "@/components/lecture/LecturePlayer";
import { youtubeId } from "@/lib/lecture-video";

type Mode = "youtube" | "file" | "pick";
type Existing = { id: string; title: string; provider: string };

async function jsonOrThrow(r: Response) {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `서버 응답 ${r.status}`);
  return d;
}

export default function LectureDialog({
  problemId,
  title,
  onClose,
  onChanged,
}: {
  problemId: string;
  title: string; // 창 위에 보일 문제 이름(예: "25P 대표 유형 009 예제")
  onClose: () => void;
  onChanged: (videoId: string | null) => void;
}) {
  const api = `/api/math-problems/${problemId}/lecture`;
  const [lecture, setLecture] = useState<Lecture | null | undefined>(undefined); // undefined=불러오는 중
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<Mode>("youtube");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [existing, setExisting] = useState<Existing[] | null>(null);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let off = false;
    fetch(api)
      .then(jsonOrThrow)
      .then((d) => !off && setLecture(d.lecture))
      .catch((e) => !off && (setError(e.message), setLecture(null)));
    return () => {
      off = true;
    };
  }, [api]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [busy, onClose]);

  useEffect(() => {
    if (mode !== "pick" || existing) return;
    fetch("/api/math-problems/lectures?videos=1")
      .then(jsonOrThrow)
      .then((d) => setExisting(d.videos))
      .catch((e) => setError(e.message));
  }, [mode, existing]);

  const showForm = lecture === null || editing;
  const urlOk = !url.trim() || youtubeId(url) !== null;
  const ready = mode === "youtube" ? !!url.trim() && urlOk : mode === "file" ? !!file : !!pick;

  async function save() {
    setError("");
    try {
      let body: Record<string, string>;
      if (mode === "youtube") body = { url };
      else if (mode === "pick") body = { videoId: pick };
      else {
        setBusy("파일 올리는 중… 창을 닫지 마세요");
        const ctype = file!.type || "video/mp4";
        const u = await jsonOrThrow(
          await fetch("/api/videos/upload-url", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ filename: file!.name, contentType: ctype }),
          })
        );
        const put = await fetch(u.uploadUrl, { method: "PUT", headers: { "Content-Type": ctype }, body: file });
        if (!put.ok) throw new Error("파일을 올리지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요");
        body = { r2Key: u.key };
      }
      if (name.trim()) body.title = name.trim();
      setBusy("저장 중…");
      const d = await jsonOrThrow(await fetch(api, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
      setLecture(d.lecture);
      setEditing(false);
      setUrl("");
      setFile(null);
      setName("");
      onChanged(d.lecture.videoId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했어요");
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!confirm("이 문제에서 해설강의를 뺄까요? (영상은 '올린 영상 고르기'에 남아 있어요)")) return;
    setError("");
    setBusy("빼는 중…");
    try {
      await jsonOrThrow(await fetch(api, { method: "DELETE" }));
      setLecture(null);
      setEditing(false);
      onChanged(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "빼지 못했어요");
    } finally {
      setBusy("");
    }
  }

  const tab = (m: Mode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      aria-pressed={mode === m}
      className={`px-3 py-1.5 rounded-lg text-sm border ${mode === m ? "border-sky-500 bg-sky-50 text-sky-700 font-semibold" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="해설강의" className="w-full max-w-2xl rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-5 py-3 border-b border-gray-200">
          <span className="font-semibold text-gray-900">해설강의</span>
          <span className="text-sm text-gray-500 truncate">{title}</span>
          <button onClick={onClose} disabled={!!busy} aria-label="닫기" className="ml-auto text-gray-400 hover:text-gray-700 text-xl leading-none disabled:opacity-30">
            ×
          </button>
        </div>
        <div className="p-5 space-y-4">
          {lecture === undefined && <p className="text-sm text-gray-400">불러오는 중…</p>}

          {lecture && (
            <div className="space-y-2">
              <LecturePlayer lecture={lecture} />
              <div className="flex items-center gap-2 text-sm">
                <span className="text-gray-700 truncate">{lecture.title}</span>
                <span className="text-xs text-gray-400">{lecture.provider === "youtube" ? "유튜브" : "올린 파일"}</span>
                <span className="ml-auto" />
                {!editing && (
                  <>
                    <button onClick={() => setEditing(true)} disabled={!!busy} className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">
                      바꾸기
                    </button>
                    <button onClick={remove} disabled={!!busy} className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50">
                      빼기
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {lecture !== undefined && showForm && (
            <div className="space-y-3 rounded-lg border border-gray-200 p-4" data-testid="lecture-form">
              <p className="text-sm text-gray-700">{lecture ? "다른 영상으로 바꾸기" : "이 문제에 해설강의 넣기"}</p>
              <div className="flex flex-wrap gap-2">
                {tab("youtube", "유튜브 링크")}
                {tab("file", "파일 올리기")}
                {tab("pick", "올린 영상 고르기")}
              </div>
              {mode === "youtube" && (
                <div>
                  <input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://youtu.be/…"
                    aria-label="유튜브 링크"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                  {!urlOk && <p className="mt-1 text-xs text-rose-600">유튜브 영상 링크가 아니에요.</p>}
                  <p className="mt-1 text-xs text-gray-400">유튜브에 &apos;일부 공개&apos;로 올리고 공유 링크를 붙여 넣으세요. 링크를 아는 사람은 누구나 볼 수 있어요.</p>
                </div>
              )}
              {mode === "file" && (
                <div>
                  <input type="file" accept="video/mp4,video/webm,video/quicktime" aria-label="영상 파일" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
                  <p className="mt-1 text-xs text-gray-400">학원 계정으로 로그인한 사람만 볼 수 있어요. mp4를 권해요.</p>
                </div>
              )}
              {mode === "pick" && (
                <div>
                  {!existing ? (
                    <p className="text-sm text-gray-400">불러오는 중…</p>
                  ) : existing.length === 0 ? (
                    <p className="text-sm text-gray-400">아직 올린 해설강의가 없어요.</p>
                  ) : (
                    <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="올린 영상" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
                      <option value="">영상을 고르세요</option>
                      {existing.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.title} ({v.provider === "youtube" ? "유튜브" : "파일"})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
              {mode !== "pick" && (
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="영상 제목(비우면 문제 이름으로)"
                  aria-label="영상 제목"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              )}
              <div className="flex items-center gap-2">
                {busy && <span className="text-xs text-gray-500">{busy}</span>}
                <span className="ml-auto" />
                {editing && (
                  <button onClick={() => setEditing(false)} disabled={!!busy} className="px-3 py-1.5 rounded-lg border border-gray-300 text-sm text-gray-600">
                    취소
                  </button>
                )}
                <button onClick={save} disabled={!ready || !!busy} className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-sm font-semibold disabled:opacity-40">
                  저장
                </button>
              </div>
            </div>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
        </div>
      </div>
    </div>
  );
}
