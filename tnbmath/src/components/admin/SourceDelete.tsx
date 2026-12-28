"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { confirmMatches } from "@/lib/source-delete-plan";

type Source = { source: string; total: number; types: string[] };
type Preview = {
  source: string;
  problems: number;
  textbooks: { title: string; inTrash: boolean }[];
  images: number;
  favorites: number;
  lectures: number;
  variants: number;
  blockers: string[];
};

// 관리자: 잘못 넣은 문제 묶음을 출처 이름으로 한꺼번에 지우기
export default function SourceDelete() {
  const [sources, setSources] = useState<Source[] | null>(null);
  const [picked, setPicked] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [backedUp, setBackedUp] = useState(false);
  const [typed, setTyped] = useState("");
  const [done, setDone] = useState("");

  async function loadSources() {
    const res = await fetch("/api/admin/source-delete", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setSources(data.sources);
    else setError(data.error || `서버 응답 ${res.status}`);
  }
  useEffect(() => {
    void loadSources();
  }, []);

  async function look(source: string) {
    setPicked(source);
    setPreview(null);
    setError("");
    setDone("");
    setTyped("");
    setBackedUp(false);
    if (!source) return;
    setBusy("무엇이 지워지는지 확인하는 중…");
    try {
      const res = await fetch(`/api/admin/source-delete?source=${encodeURIComponent(source)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `서버 응답 ${res.status}`);
      setPreview(data.preview);
    } catch (e) {
      setError(e instanceof Error ? e.message : "확인하지 못했어요");
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!preview) return;
    setBusy(`'${preview.source}' 지우는 중… 문제가 많으면 1분쯤 걸려요. 창을 닫지 마세요.`);
    setError("");
    try {
      const res = await fetch("/api/admin/source-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: preview.source, confirm: typed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `서버 응답 ${res.status} — 같은 버튼을 다시 누르면 남은 것만 지워요`);
      setDone(
        `지웠어요: 문제 ${data.problems.toLocaleString()}개, 교재 ${data.textbooks}권, 그림 ${data.images.toLocaleString()}개.` +
          (data.filesFailed ? " (저장소의 그림 파일 일부는 못 지웠지만 화면에는 안 보여요.)" : "")
      );
      setPreview(null);
      setPicked("");
      setTyped("");
      setBackedUp(false);
      await loadSources();
    } catch (e) {
      setError(e instanceof Error ? e.message : "지우지 못했어요");
    } finally {
      setBusy("");
    }
  }

  const blocked = !!preview?.blockers.length;
  const canDelete = !!preview && !blocked && preview.problems > 0 && backedUp && confirmMatches(preview.source, typed) && !busy;

  return (
    <div className="bg-white rounded-xl border border-red-100 shadow-sm p-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-gray-900">잘못 넣은 묶음 지우기</h2>
        <p className="text-sm text-gray-600 mt-1">
          출처 이름으로 문제를 한꺼번에 지워요. 그 출처로 만든 교재(휴지통에 있는 것도)와 그 문제만 쓰는 그림도 함께 지워요. 지우면
          되돌릴 수 없으니 <b>먼저 백업</b>을 받으세요.
        </p>
      </div>

      <label className="block text-sm">
        <span className="font-medium text-gray-800">1. 출처 고르기</span>
        <select
          value={picked}
          disabled={!sources || !!busy}
          onChange={(e) => void look(e.target.value)}
          className="mt-2 block w-full border border-gray-300 rounded px-2 py-1.5"
        >
          <option value="">{sources ? "— 출처를 고르세요 —" : "불러오는 중…"}</option>
          {sources?.map((s) => (
            <option key={s.source} value={s.source}>
              {s.source} · {s.total.toLocaleString()}문제{s.types.length ? ` (${s.types.join("·")})` : ""}
            </option>
          ))}
        </select>
      </label>

      {busy && <p className="text-sm text-gray-600">{busy}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {done && <p className="text-sm font-medium text-emerald-700">{done}</p>}

      {preview && !busy && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-gray-800">2. 지워지는 것</p>
          <ul className="text-sm text-gray-800 list-disc pl-5 space-y-0.5">
            <li>
              문제 <b>{preview.problems.toLocaleString()}개</b> (출처 &lsquo;{preview.source}&rsquo;)
            </li>
            <li>
              교재 <b>{preview.textbooks.length}권</b>
              {preview.textbooks.length > 0 &&
                `: ${preview.textbooks.map((t) => `'${t.title}'${t.inTrash ? "(휴지통)" : ""}`).join(", ")}`}
            </li>
            <li>그림 {preview.images.toLocaleString()}개</li>
            {preview.favorites > 0 && <li>즐겨찾기 표시 {preview.favorites}개</li>}
            {preview.lectures > 0 && <li>해설강의 연결 {preview.lectures}개(영상 자체는 남아요)</li>}
            {preview.variants > 0 && <li>이 문제로 만든 AI 변형 문제 {preview.variants}개는 남기고, 원본 연결만 끊어요</li>}
          </ul>

          {blocked ? (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 space-y-1">
              <p className="font-medium">지금은 지울 수 없어요</p>
              {preview.blockers.map((b) => (
                <p key={b}>{b}</p>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-medium text-gray-800">3. 확인하고 지우기</p>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={backedUp} onChange={(e) => setBackedUp(e.target.checked)} className="mt-1" />
                <span>
                  <Link href="/admin/backup" className="text-emerald-700 underline">
                    데이터 백업
                  </Link>
                  을 방금 받았어요.
                </span>
              </label>
              <label className="block text-sm">
                확인을 위해 출처 이름 <b>{preview.source}</b> 를 그대로 적어 주세요
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  className="mt-1 block w-full max-w-sm border border-gray-300 rounded px-2 py-1"
                />
              </label>
              <button
                onClick={remove}
                disabled={!canDelete}
                className="px-5 py-2.5 bg-red-700 text-white rounded-lg text-sm font-medium hover:bg-red-800 disabled:opacity-40"
              >
                {preview.problems.toLocaleString()}문제 지우기
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
