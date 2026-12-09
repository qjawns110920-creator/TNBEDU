"use client";

// 문제은행 카드 아래에 열리는 "AI 변형 문제" 패널.
// 만들기 → (원본·변형 나란히) 확인 → 저장 / 고쳐서 저장 / 버리기. 저장 전에는 어디에도 남지 않는다.
// 그림 문제: 만들기 → 새 그림을 이 브라우저에서 PNG로 바꿔 /verify로 정답 확인 → 원본 그림과 새 그림을 나란히 보여 준다.
import { useEffect, useState } from "react";
import MathText from "@/components/MathText";
import { answerView } from "@/lib/math-answer-view";
import {
  SAVED_CHECK_LABEL,
  VARIANT_CHECK_LABEL,
  VARIANT_KIND_LABEL,
  type RawVariant,
  type SavedVariantCheck,
  type VariantDraft,
  type VariantKind,
} from "@/lib/math-variant";

const svgSrc = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

// 새 그림(SVG)을 PNG로(AI는 SVG를 못 읽는다). 이 브라우저의 글꼴로 그려서 그림 속 글자가 빠지지 않는다.
async function svgToPng(svg: string): Promise<string | null> {
  try {
    const img = new Image();
    await new Promise<void>((ok, bad) => {
      img.onload = () => ok();
      img.onerror = () => bad(new Error("그림을 읽지 못했어요"));
      img.src = svgSrc(svg);
    });
    const w = img.naturalWidth || 440;
    const h = img.naturalHeight || 330;
    const scale = Math.min(2, 1600 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } catch {
    return null;
  }
}

interface Saved {
  id: string;
  problemLatex: string;
  answer: string | null;
  variantKind: string | null;
  variantCheck: string | null;
  figureImageId?: string | null;
}

type Card = VariantDraft & { key: number; edit: { problemLatex: string; answer: string; solution: string }; saving?: boolean; error?: string; confirmed: boolean };

const toCards = (drafts: VariantDraft[]): Card[] => {
  const base = Date.now();
  return drafts.map((v, i) => ({
    ...v,
    key: base + i,
    edit: { problemLatex: v.problemLatex, answer: v.answer, solution: v.solution },
    confirmed: false,
  }));
};

const CHECK_STYLE = {
  verified: "bg-emerald-100 text-emerald-800",
  mismatch: "bg-red-100 text-red-700",
  unverifiable: "bg-amber-100 text-amber-800",
} as const;

// onSaved: 저장한 변형 문제(문제은행에 새로 들어간 문제)를 넘겨준다
export default function VariantPanel({
  problemId,
  originalLatex,
  originalFigureId,
  onSaved,
  saveLabel = "문제은행에 저장",
}: {
  problemId: string;
  originalLatex: string;
  originalFigureId?: string | null; // 그림 문제면 원본 그림(나란히 보기용)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSaved?: (problem: any) => void;
  saveLabel?: string;
}) {
  const [saved, setSaved] = useState<Saved[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(""); // 그림 문제: 진행 단계 안내
  const [dropped, setDropped] = useState<string[]>([]);
  const [error, setError] = useState("");
  // 원본 그림 설계도(변형 그림의 바탕). checked: ok 같음 · fixed 한 번 고침 · unchecked 확인 못 함
  const [origin, setOrigin] = useState<{ svg: string; checked: string; note: string | null } | null>(null);
  const [originWarn, setOriginWarn] = useState("");
  const hasFigure = !!originalFigureId;

  // 그림 문제: 원본 그림을 설계도로 한 번 옮겨 두고(저장돼 있으면 그대로), 다시 그린 그림을 원본과 비교해 저장한다.
  // 실패해도 변형은 만든다(예전처럼 그림을 처음부터 그림).
  async function prepareOrigin(refresh = false) {
    setOriginWarn("");
    setStage("원본 그림을 설계도로 옮기는 중… (문제마다 처음 한 번만, 1분쯤)");
    const r = await fetch(`/api/math-problems/${problemId}/figure-spec`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(refresh ? { refresh: true } : {}),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setOrigin(null);
      setOriginWarn(`원본 설계도를 만들지 못해 그림을 처음부터 그려요(${d.error || "오류"}).`);
      return;
    }
    if (d.cached) {
      setOrigin({ svg: d.svg, checked: d.checked, note: d.note });
      return;
    }
    setStage("옮긴 설계도를 원본 그림과 비교하는 중…");
    const png = await svgToPng(d.svg);
    const cr = await fetch(`/api/math-problems/${problemId}/figure-spec`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spec: d.spec, png }),
    });
    const cd = await cr.json().catch(() => ({}));
    if (!cr.ok) {
      setOrigin(null);
      setOriginWarn(`원본 설계도를 확인하지 못해 그림을 처음부터 그려요(${cd.error || "오류"}).`);
      return;
    }
    setOrigin({ svg: cd.svg, checked: cd.checked, note: cd.note });
  }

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
    setDropped([]);
    try {
      if (hasFigure) await prepareOrigin();
      setStage(hasFigure ? "변형 문제와 새 그림을 만드는 중… (1~2분)" : "");
      const r = await fetch(`/api/math-problems/${problemId}/variants`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "변형 문제를 만들지 못했어요.");
      if (Array.isArray(d.pending)) {
        // 그림 문제: 새 그림을 PNG로 바꿔 그림과 함께 다시 풀어 보게 한다
        const pending = d.pending as RawVariant[];
        setDropped(Array.isArray(d.dropped) ? d.dropped : []);
        setStage("새 그림을 보여 주며 정답을 확인하는 중…");
        const images = await Promise.all(pending.map((v) => (v.figureSvg ? svgToPng(v.figureSvg) : Promise.resolve(null))));
        const vr = await fetch(`/api/math-problems/${problemId}/variants/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ variants: pending.map((v) => ({ ...v, figureSvg: undefined })), images }), // 그림은 서버가 설계도로 다시 그린다
        });
        const vd = await vr.json().catch(() => ({}));
        if (vr.ok) setCards(toCards(vd.drafts as VariantDraft[]));
        else {
          // 확인이 실패해도 만든 문제는 보여 준다(검증 못 함 → 선생님이 직접 확인)
          setCards(
            toCards(
              pending.map((v) => ({
                ...v,
                formulaCheck: "none",
                solvedAnswer: null,
                check: "unverifiable",
                reasons: [`정답 확인을 하지 못했어요(${vd.error || "오류"}). 직접 풀어 보고 확인해 주세요.`, "새 그림을 원본과 나란히 보고 글의 숫자와 맞는지 확인해 주세요."],
              }))
            )
          );
        }
      } else setCards(toCards(d.drafts as VariantDraft[]));
    } catch (e) {
      setError(e instanceof Error ? e.message : "변형 문제를 만들지 못했어요.");
    } finally {
      setBusy(false);
      setStage("");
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
        body: JSON.stringify({ kind: c.kind, check: c.check, edited: isEdited(c), confirmed: c.confirmed, ...c.edit, figure: c.figure ?? undefined, figureIssue: !!c.figureIssue }),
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
        <span className="text-xs text-gray-500">
          {hasFigure
            ? "그림 문제라 숫자 변형 3개와 바뀐 숫자에 맞춘 새 그림을 만들고, 새 그림을 보여 주며 정답을 확인해요. 저장한 것만 문제은행에 들어가요."
            : "숫자 변형 2개 + 구조 변형 1개를 만들고 정답을 확인해요. 저장한 것만 문제은행에 들어가요."}
        </span>
        <button
          onClick={make}
          disabled={busy}
          className="ml-auto px-3 py-1.5 text-xs rounded-lg bg-violet-700 text-white hover:bg-violet-800 disabled:opacity-50"
        >
          {busy ? (hasFigure ? "만드는 중…" : "만드는 중… (1분쯤 걸려요)") : cards.length ? "새로 3개 더 만들기" : "변형 3개 만들기"}
        </button>
      </div>
      {stage && <p className="text-xs text-violet-800" data-testid="variant-stage">{stage}</p>}
      {originWarn && <p className="text-xs text-amber-800" data-testid="variant-origin-warn">{originWarn}</p>}
      {origin && (
        <details className="text-xs text-gray-600" data-testid="variant-origin">
          <summary className="cursor-pointer">
            원본 설계도(변형 그림의 바탕):{" "}
            {origin.checked === "ok" ? "원본과 같음" : origin.checked === "fixed" ? "원본과 비교해 한 번 고침" : "원본과 비교하지 못함"}
            {origin.note ? ` — ${origin.note}` : ""}
          </summary>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <figure className="border border-gray-200 rounded p-1 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/math-images/${originalFigureId}`} alt="원본 그림" className="max-h-40 max-w-full mx-auto" />
              <figcaption className="text-center text-gray-500">원본 그림</figcaption>
            </figure>
            <figure className="border border-gray-300 rounded p-1 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={svgSrc(origin.svg)} alt="원본 설계도로 그린 그림" className="max-h-40 max-w-full mx-auto" data-testid="variant-origin-figure" />
              <figcaption className="text-center text-gray-500">설계도로 다시 그린 원본</figcaption>
            </figure>
          </div>
          <button
            type="button"
            className="mt-1 underline text-violet-700 disabled:opacity-50"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await prepareOrigin(true);
              } finally {
                setBusy(false);
                setStage("");
              }
            }}
          >
            원본 설계도 다시 만들기
          </button>
          <span className="ml-1 text-gray-400">(다시 그린 원본이 원본 그림과 다르면 눌러 주세요)</span>
        </details>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      {dropped.length > 0 && (
        <ul className="text-xs text-amber-800 list-disc pl-4" data-testid="variant-dropped">
          {dropped.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}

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
                {s.figureImageId && <span className="shrink-0 text-gray-400">그림</span>}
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
            {originalFigureId && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/math-images/${originalFigureId}`} alt="원본 그림" className="mt-2 max-h-48 max-w-full" />
            )}
          </div>
        </details>
      )}

      {cards.map((c, i) => {
        const edited = isEdited(c);
        const autoOk = c.check === "verified" && !edited && !c.figureIssue;
        return (
          <div key={c.key} className="bg-white rounded-lg border border-gray-200 p-3 space-y-2" data-testid="variant-card">
            <div className="flex items-center gap-1.5 flex-wrap text-xs">
              <span className="font-medium text-gray-700">변형 {i + 1}</span>
              <span className={`px-1.5 py-0.5 rounded ${c.kind === "structure" ? "bg-orange-100 text-orange-800" : "bg-violet-100 text-violet-800"}`}>
                {VARIANT_KIND_LABEL[c.kind]}
              </span>
              <span className={`px-1.5 py-0.5 rounded ${CHECK_STYLE[c.check]}`}>{VARIANT_CHECK_LABEL[c.check]}</span>
              {c.figureIssue && <span className="px-1.5 py-0.5 rounded bg-red-600 text-white" data-testid="variant-figure-issue">그림 이상</span>}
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
            {c.figureSvg && (
              <div className="grid grid-cols-2 gap-2" data-testid="variant-figures">
                {originalFigureId && (
                  <figure className="border border-gray-200 rounded p-1 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/math-images/${originalFigureId}`} alt="원본 그림" className="max-h-48 max-w-full mx-auto" />
                    <figcaption className="text-center text-xs text-gray-500">원본 그림</figcaption>
                  </figure>
                )}
                <figure className="border border-violet-300 rounded p-1 bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={svgSrc(c.figureSvg)} alt="새 그림" className="max-h-48 max-w-full mx-auto" data-testid="variant-new-figure" />
                  <figcaption className="text-center text-xs text-violet-700">새 그림</figcaption>
                </figure>
              </div>
            )}
            <p className="text-xs text-gray-600">
              정답: <MathText text={answerView(c.edit.answer)} />
              {c.solvedAnswer && c.check === "mismatch" && c.solvedAnswer !== c.answer && <span className="text-red-600"> · 다시 풀어 본 답: {c.solvedAnswer}</span>}
            </p>
            <details className="text-xs">
              <summary className="cursor-pointer text-gray-500">풀이 보기 · 고치기</summary>
              <div className="mt-2 space-y-2">
                {c.figureSvg && <p className="text-amber-800">그림은 여기서 고칠 수 없어요. 글의 숫자를 고치면 그림과 맞는지 꼭 확인하세요(그림이 틀렸으면 버리고 새로 만들어 주세요).</p>}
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
