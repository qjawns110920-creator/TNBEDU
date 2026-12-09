"use client";

// 담은 문제 하나의 쌍둥이·유사 문제 창(학습지 만들기 화면 오른쪽에서 열림).
// 쌍둥이 = 글은 같고 숫자만 다른 문제·AI 변형(lib/math-twin.ts), 유사 = 같은 유형(유형 코드가 같은) 다른 문제.
// 문제마다 [교체](이 자리를 바꿈) / [추가](바로 뒤에 담음). 난이도 버튼으로 거른다.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import ProblemCard, { type CardProblem } from "@/components/math/ProblemCard";
import { DIFFICULTIES } from "@/lib/worksheet-compose";

const STEP = 10;

export default function TwinDrawer<P extends CardProblem>({
  number,
  target,
  sheetIds,
  onSwap,
  onAdd,
  onClose,
}: {
  number: number; // 학습지에서 몇 번인지
  target: P;
  sheetIds: string[]; // 이미 담은 문제(목록에서 뺀다)
  onSwap: (p: P) => void;
  onAdd: (p: P) => void;
  onClose: () => void;
}) {
  const [difficulty, setDifficulty] = useState<string | null>(null);
  const [limit, setLimit] = useState(STEP);
  const [data, setData] = useState<{ twins: P[]; similar: P[]; moreSimilar: boolean; reason?: string } | null>(null);
  const [error, setError] = useState("");
  const exclude = sheetIds.join(",");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setError("");
      try {
        const q = new URLSearchParams({ id: target.id, exclude, limit: String(limit) });
        if (difficulty) q.set("difficulty", difficulty);
        const res = await fetch(`/api/math-problems/twins?${q}`);
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "불러오지 못했어요.");
        if (!cancelled) setData(d);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "불러오지 못했어요.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [target.id, exclude, difficulty, limit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const btn = "px-2 py-0.5 rounded border text-xs";
  const card = (p: P, kind: "twin" | "similar") => (
    <ProblemCard
      key={p.id}
      problem={p}
      testId={kind === "twin" ? "twin-card" : "similar-card"}
      actions={
        <>
          <button onClick={() => onSwap(p)} className={`${btn} border-emerald-400 text-emerald-700 hover:bg-emerald-50`} data-testid="twin-swap" title={`${number}번을 이 문제로 바꿔요`}>
            ⇄ 교체
          </button>
          <button onClick={() => onAdd(p)} className={`${btn} border-gray-300 text-gray-700 hover:bg-gray-50`} data-testid="twin-add" title={`${number}번 바로 뒤에 담아요`}>
            + 추가
          </button>
        </>
      }
    />
  );

  // 학습지 칸(sticky)이 따로 층을 만들어 위쪽 메뉴 아래에 깔리므로 body에 바로 그린다
  return createPortal(
    <div className="fixed inset-0 bg-black/30 z-50 flex justify-end" onClick={onClose}>
      <div role="dialog" aria-label={`${number}번 쌍둥이·유사 문제`} className="bg-gray-50 w-full max-w-2xl h-full flex flex-col shadow-xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-3 px-5 py-4 border-b border-gray-200 bg-white">
          <div className="min-w-0">
            <h3 className="font-bold text-gray-900">{number}번 쌍둥이 · 유사 문제</h3>
            <p className="text-xs text-gray-500">교체하면 {number}번 자리가 바뀌고, 추가하면 바로 뒤에 담겨요.</p>
          </div>
          <button onClick={onClose} className="ml-auto text-2xl leading-none text-gray-500 hover:text-gray-900" aria-label="닫기">
            ×
          </button>
        </header>
        <div className="flex flex-wrap gap-1.5 px-5 py-3 border-b border-gray-200 bg-white" role="group" aria-label="난이도로 거르기">
          {[null, ...DIFFICULTIES].map((d) => (
            <button
              key={d ?? "all"}
              onClick={() => {
                setDifficulty(d);
                setLimit(STEP);
              }}
              aria-pressed={difficulty === d}
              data-testid={`twin-diff-${d ?? "all"}`}
              className={`px-3 py-1 rounded-lg border text-sm ${difficulty === d ? "border-emerald-500 bg-emerald-50 text-emerald-800 font-semibold" : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"}`}
            >
              {d ?? "전체"}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <details className="rounded-lg border border-gray-200 bg-white">
            <summary className="cursor-pointer px-3 py-2 text-sm text-gray-600">지금 {number}번 문제 보기</summary>
            <div className="px-2 pb-2">
              <ProblemCard problem={target} />
            </div>
          </details>

          {error && <p className="text-sm text-red-600">{error}</p>}
          {!data && !error && <p className="text-sm text-gray-400 py-8 text-center">불러오는 중...</p>}
          {data && (
            <>
              <section className="space-y-2" data-testid="twin-section">
                <h4 className="font-semibold text-gray-800">
                  ● 쌍둥이 문제 <span className="text-sm font-normal text-gray-500">{data.twins.length}개 · 숫자만 다른 문제와 AI 변형</span>
                </h4>
                {data.twins.length === 0 ? (
                  <p className="text-sm text-gray-500 rounded-lg bg-white border border-dashed border-gray-300 px-3 py-4">
                    {difficulty ? `${difficulty} 난이도의 ` : ""}쌍둥이 문제가 없어요. 담은 문제의 <b>AI 변형</b>으로 만들 수 있어요.
                  </p>
                ) : (
                  data.twins.map((p) => card(p, "twin"))
                )}
              </section>

              <section className="space-y-2" data-testid="similar-section">
                <h4 className="font-semibold text-gray-800">
                  ● 유사 문제 <span className="text-sm font-normal text-gray-500">같은 유형의 다른 문제</span>
                </h4>
                {data.similar.length === 0 ? (
                  <p className="text-sm text-gray-500 rounded-lg bg-white border border-dashed border-gray-300 px-3 py-4">
                    {data.reason ?? `${difficulty ? `${difficulty} 난이도의 ` : ""}같은 유형 문제가 문제은행에 더 없어요.`}
                  </p>
                ) : (
                  data.similar.map((p) => card(p, "similar"))
                )}
                {data.moreSimilar && (
                  <button onClick={() => setLimit((l) => l + STEP)} className="w-full py-2 text-sm rounded-lg border border-gray-300 bg-white hover:bg-gray-50" data-testid="twin-more">
                    유사 문제 더 불러오기
                  </button>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
