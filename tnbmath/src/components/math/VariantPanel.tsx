"use client";

// 문제은행 카드 아래에 열리는 "AI 변형 문제" 패널.
// 만들기 → (원본·변형 나란히) 확인 → 저장 / 고쳐서 저장 / 버리기. 저장 전에는 어디에도 남지 않는다.
import { useEffect, useState } from "react";
import MathText from "@/components/MathText";
import { answerView } from "@/lib/math-answer-view";
import {
  SAVED_CHECK_LABEL,
  VARIANT_CHECK_LABEL,
  VARIANT_KIND_LABEL,
  type SavedVariantCheck,
  type VariantDraft,
  type VariantKind,
} from "@/lib/math-variant";

interface Saved {
  id: string;
  problemLatex: string;
  answer: string | null;
  variantKind: string | null;
  variantCheck: string | null;
}

type Card = VariantDraft & { key: number; edit: { problemLatex: string; answer: string; solution: string }; saving?: boolean; error?: string; confirmed: boolean };

const CHECK_STYLE = {
  verified: "bg-emerald-100 text-emerald-800",
  mismatch: "bg-red-100 text-red-700",
  unverifiable: "bg-amber-100 text-amber-800",
} as const;

// onSaved: 저장한 변형 문제(문제은행에 새로 들어간 문제)를 넘겨준다
export default function VariantPanel({
  problemId,
  originalLatex,
  onSaved,
  saveLabel = "문제은행에 저장",
}: {
  problemId: string;
  originalLatex: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSaved?: (problem: any) => void;
  saveLabel?: string;
}) {
  const [saved, setSaved] = useState<Saved[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function loadSaved() {
    const r = await fetch(`/api/math-problems/${problemId}/variants`);
    const d = await r.json().catch(() => ({}));
    if (r.ok) setSaved(d.variants ?? []);
  }
  useEffect(() => {
    loadSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemId]);

  async function make() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/math-problems/${problemId}/variants`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "변형 문제를 만들지 못했어요.");
      const base = Date.now();
      setCards((d.drafts as VariantDraft[]).map((v, i) => ({
        ...v,
        key: base + i,
        edit: { problemLatex: v.problemLatex, answer: v.answer, solution: v.solution },
        confirmed: false,
      })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "변형 문제를 만들지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  const patch = (key: number, p: Partial<Card>) => setCards((cs) => cs.map((c) => (c.key === key ? { ...c, ...p } : c)));
  const isEdited = (c: Card) => c.edit.problemLatex !== c.problemLatex || c.edit.answer !== c.answer || c.edit.solution !== c.solution;

  async function save(c: Card) {
    patch(c.key, { saving: true, error: undefined });
    try {
      const r = await fetch(`/api/math-problems/${problemId}/variants/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: c.kind, check: c.check, edited: isEdited(c), confirmed: c.confirmed, ...c.edit }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "저장하지 못했어요.");
      setCards((cs) => cs.filter((x) => x.key !== c.key));
      await loadSaved();
      onSaved?.(d.problem);
    } catch (e) {
      patch(c.key, { saving: false, error: e instanceof Error ? e.message : "저장하지 못했어요." });
    }
  }

  return (
    <div className="border border-violet-200 bg-violet-50/40 rounded-lg p-3 space-y-3" data-testid="variant-panel">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-semibold text-violet-900">AI 변형 문제</span>
        <span className="text-xs text-gray-500">숫자 변형 2개 + 구조 변형 1개를 만들고 정답을 확인해요. 저장한 것만 문제은행에 들어가요.</span>
        <button
          onClick={make}
          disabled={busy}
          className="ml-auto px-3 py-1.5 text-xs rounded-lg bg-violet-700 text-white hover:bg-violet-800 disabled:opacity-50"
        >
          {busy ? "만드는 중… (1분쯤 걸려요)" : cards.length ? "새로 3개 더 만들기" : "변형 3개 만들기"}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}

      {saved.length > 0 && (
        <div className="text-xs text-gray-600">
          <p className="font-medium mb-1">이 문제에서 저장한 변형 {saved.length}개</p>
          <ul className="space-y-1">
            {saved.map((s) => (
              <li key={s.id} className="flex gap-2 items-baseline">
                <span className="shrink-0 px-1.5 py-0.5 rounded bg-violet-100 text-violet-800">
                  {VARIANT_KIND_LABEL[(s.variantKind as VariantKind) ?? "number"] ?? "변형"}
                </span>
                <span className="truncate">
                  <MathText text={s.problemLatex.split("\n")[0]} />
                </span>
                <span className="shrink-0 text-gray-400">{SAVED_CHECK_LABEL[s.variantCheck as SavedVariantCheck] ?? ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {cards.length > 0 && (
        <details className="text-xs text-gray-600" open>
          <summary className="cursor-pointer">원본 문제 보기</summary>
          <div className="mt-1 p-2 bg-white rounded border border-gray-200 text-sm">
            <MathText text={originalLatex} />
          </div>
        </details>
      )}

      {cards.map((c, i) => {
        const edited = isEdited(c);
        const autoOk = c.check === "verified" && !edited;
        return (
          <div key={c.key} className="bg-white rounded-lg border border-gray-200 p-3 space-y-2" data-testid="variant-card">
            <div className="flex items-center gap-1.5 flex-wrap text-xs">
              <span className="font-medium text-gray-700">변형 {i + 1}</span>
              <span className={`px-1.5 py-0.5 rounded ${c.kind === "structure" ? "bg-orange-100 text-orange-800" : "bg-violet-100 text-violet-800"}`}>
                {VARIANT_KIND_LABEL[c.kind]}
              </span>
              <span className={`px-1.5 py-0.5 rounded ${CHECK_STYLE[c.check]}`}>{VARIANT_CHECK_LABEL[c.check]}</span>
              {edited && <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">고침</span>}
              {c.change && <span className="text-gray-400">{c.change}</span>}
            </div>
            <ul className="text-xs text-gray-600 list-disc pl-4">
              {c.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <div className="text-sm leading-relaxed">
              <MathText text={c.edit.problemLatex} />
            </div>
            <p className="text-xs text-gray-600">
              정답: <MathText text={answerView(c.edit.answer)} />
              {c.solvedAnswer && c.check === "mismatch" && <span className="text-red-600"> · 다시 풀어 본 답: {c.solvedAnswer}</span>}
            </p>
            <details className="text-xs">
              <summary className="cursor-pointer text-gray-500">풀이 보기 · 고치기</summary>
              <div className="mt-2 space-y-2">
                {c.edit.solution && (
                  <div className="p-2 bg-gray-50 rounded text-gray-700">
                    <MathText text={c.edit.solution} />
                  </div>
                )}
                <label className="block">
                  문제
                  <textarea
                    value={c.edit.problemLatex}
                    onChange={(e) => patch(c.key, { edit: { ...c.edit, problemLatex: e.target.value } })}
                    rows={5}
                    className="mt-1 w-full border border-gray-300 rounded p-2 font-mono"
                  />
                </label>
                <label className="block">
                  정답
                  <input
                    value={c.edit.answer}
                    onChange={(e) => patch(c.key, { edit: { ...c.edit, answer: e.target.value } })}
                    className="mt-1 w-full border border-gray-300 rounded p-2 font-mono"
                    aria-label="변형 정답"
                  />
                </label>
                <label className="block">
                  풀이
                  <textarea
                    value={c.edit.solution}
                    onChange={(e) => patch(c.key, { edit: { ...c.edit, solution: e.target.value } })}
                    rows={4}
                    className="mt-1 w-full border border-gray-300 rounded p-2 font-mono"
                  />
                </label>
              </div>
            </details>
            {!autoOk && (
              <label className="flex items-center gap-2 text-xs text-amber-800">
                <input type="checkbox" checked={c.confirmed} onChange={(e) => patch(c.key, { confirmed: e.target.checked })} />
                직접 풀어 보고 문제와 정답이 맞는 것을 확인했어요
              </label>
            )}
            {c.error && <p className="text-xs text-red-600">{c.error}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => save(c)}
                disabled={c.saving || (!autoOk && !c.confirmed)}
                className="px-3 py-1.5 text-xs rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40"
              >
                {c.saving ? "저장 중…" : edited ? `고친 대로 ${saveLabel}` : saveLabel}
              </button>
              <button
                onClick={() => setCards((cs) => cs.filter((x) => x.key !== c.key))}
                className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50"
              >
                버리기
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
