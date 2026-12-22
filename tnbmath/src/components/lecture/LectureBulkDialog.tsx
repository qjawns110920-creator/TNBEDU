"use client";

// 교재 한 쪽의 해설강의를 한꺼번에: 문항마다 유튜브 링크 칸. 지금 붙은 유튜브 링크는 미리 채워 둔다.
// 바뀐 줄만 저장한다 — 링크를 지우면 빼기, 올린 파일 영상은 칸을 비워 두면 그대로 둔다.
// 서버: GET/PUT /api/math-problems/lectures
import { useEffect, useState } from "react";
import { youtubeId } from "@/lib/lecture-video";

type Row = { problemId: string; label: string };
type Detail = { videoId: string; provider: string; url: string; title: string };

export default function LectureBulkDialog({
  title,
  rows,
  onClose,
  onSaved,
}: {
  title: string; // 예: "01 제곱근과 실수 · 25P"
  rows: Row[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [details, setDetails] = useState<Record<string, Detail> | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const ids = rows.map((r) => r.problemId).join(",");
    fetch(`/api/math-problems/lectures?detail=1&ids=${encodeURIComponent(ids)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "불러오지 못했어요");
        setDetails(d.details);
        setVals(Object.fromEntries(rows.map((r) => [r.problemId, d.details[r.problemId]?.url ?? ""])));
      })
      .catch((e) => setError(e.message));
  }, [rows]);

  const initial = (pid: string) => details?.[pid]?.url ?? "";
  const changed = rows.filter((r) => (vals[r.problemId] ?? "").trim() !== initial(r.problemId).trim());
  const bad = rows.filter((r) => (vals[r.problemId] ?? "").trim() && !youtubeId(vals[r.problemId]));

  async function save() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/math-problems/lectures", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: changed.map((r) => ({ problemId: r.problemId, url: vals[r.problemId] ?? "" })) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "저장하지 못했어요");
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="해설강의 한꺼번에" className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-5 py-3 border-b border-gray-200">
          <span className="font-semibold text-gray-900">해설강의 한꺼번에</span>
          <span className="text-sm text-gray-500 truncate">{title}</span>
          <button onClick={onClose} disabled={busy} aria-label="닫기" className="ml-auto text-gray-400 hover:text-gray-700 text-xl leading-none">
            ×
          </button>
        </div>
        <p className="px-5 pt-3 text-xs text-gray-500">
          문항마다 유튜브 링크를 붙여 넣으세요. 링크를 지우면 그 문항에서 빠져요. 파일로 올린 영상은 칸을 비워 두면 그대로 있어요(파일은 ▶ 버튼에서 넣어요).
        </p>
        <ol className="flex-1 overflow-y-auto px-5 py-3 space-y-2" data-testid="lecture-bulk-rows">
          {!details && !error && <li className="text-sm text-gray-400">불러오는 중…</li>}
          {details &&
            rows.map((r) => {
              const d = details[r.problemId];
              const v = vals[r.problemId] ?? "";
              const wrong = !!v.trim() && !youtubeId(v);
              return (
                <li key={r.problemId} className="flex items-center gap-3">
                  <span className="w-36 shrink-0 text-sm text-gray-600 leading-tight break-keep">{r.label}</span>
                  <div className="flex-1 min-w-0">
                    <input
                      value={v}
                      onChange={(e) => setVals((s) => ({ ...s, [r.problemId]: e.target.value }))}
                      placeholder={d && d.provider !== "youtube" ? "올린 파일 영상이 있어요(바꾸려면 링크 입력)" : "https://youtu.be/…"}
                      aria-label={`${r.label} 유튜브 링크`}
                      className={`w-full border rounded-lg px-3 py-1.5 text-sm ${wrong ? "border-rose-400" : "border-gray-300"}`}
                    />
                    {wrong && <p className="text-xs text-rose-600 mt-0.5">유튜브 영상 링크가 아니에요.</p>}
                  </div>
                </li>
              );
            })}
        </ol>
        <div className="flex items-center gap-2 px-5 py-3 border-t border-gray-200">
          {error && <span className="text-sm text-rose-600">{error}</span>}
          <span className="ml-auto text-xs text-gray-500">바뀐 문항 {changed.length}개</span>
          <button onClick={onClose} disabled={busy} className="px-3 py-1.5 rounded-lg border border-gray-300 text-sm text-gray-600">
            취소
          </button>
          <button onClick={save} disabled={busy || !changed.length || bad.length > 0} className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-sm font-semibold disabled:opacity-40">
            {busy ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
