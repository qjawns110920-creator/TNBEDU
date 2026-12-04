"use client";

// 문제 한 개를 카드로 보여 준다(학습지 만들기 '직접 고르기'·'담은 문제', 문제은행 목록이 같은 모양을 쓴다).
// 윗줄: [앞쪽 칸] 번호 · 유형 이름 ……… [버튼들]
// 아래: 왼쪽 세로 칸(난이도·객관식/주관식·출처) | 문제 전체(그림 포함) + 아래 칸
import type { ReactNode } from "react";
import MathText from "@/components/MathText";
import { typeLabel, useMathTypes } from "@/components/math/MathTypePicker";
import { detectChoicesCount, stripFigurePlaceholder } from "@/lib/math-worksheet";
import { difficultyLabelOf, normalizeDifficulty } from "@/lib/difficulty";

export interface CardProblem {
  id: string;
  problemLatex: string;
  typeCode?: string | null;
  unit?: string | null;
  difficulty?: string | null;
  source?: string | null;
  figureImageId?: string | null;
  figureRedrawImageId?: string | null;
  useFigureRedraw?: boolean | null;
}

const DIFF_COLOR: Record<string, string> = {
  하: "bg-sky-50 text-sky-700 border-sky-200",
  중하: "bg-teal-50 text-teal-700 border-teal-200",
  중: "bg-emerald-50 text-emerald-700 border-emerald-200",
  상: "bg-amber-50 text-amber-700 border-amber-200",
  최상: "bg-rose-50 text-rose-700 border-rose-200",
};

export function figureIdOf(p: CardProblem): string | null {
  return p.useFigureRedraw && p.figureRedrawImageId ? p.figureRedrawImageId : p.figureImageId ?? null;
}

export default function ProblemCard({
  problem: p,
  number,
  lead,
  actions,
  side,
  children,
  footer,
  showFigure = true,
  dimmed = false,
  highlight = false,
  onBodyClick,
  testId,
}: {
  problem: CardProblem;
  number?: number | string | null; // 왼쪽 위 큰 번호(없으면 생략)
  lead?: ReactNode; // 번호 앞(끌기 손잡이·체크·☆)
  actions?: ReactNode; // 윗줄 오른쪽 버튼들
  side?: ReactNode; // 왼쪽 세로 칸 맨 아래에 더할 것
  children?: ReactNode; // 문제 아래(정답·배점 입력, 펼친 칸 등)
  footer?: ReactNode; // 카드 맨 아래 줄
  showFigure?: boolean; // 그림을 카드에 보여 줄지(문제은행은 따로 큰 그림 칸이 있어 끔)
  dimmed?: boolean; // 이미 담은 문제 등
  highlight?: boolean; // 고른 문제
  onBodyClick?: () => void; // 본문을 누르면(예: 담기)
  testId?: string;
}) {
  const types = useMathTypes();
  const typeName = (p.typeCode && typeLabel(types, p.typeCode).split(" · ").pop()) || p.unit || "유형 없음";
  const typeFull = p.typeCode ? typeLabel(types, p.typeCode) : p.unit || "";
  const diff = normalizeDifficulty(p.difficulty);
  const choice = detectChoicesCount(p.problemLatex) === 5;
  const fig = showFigure ? figureIdOf(p) : null;
  const text = fig ? stripFigurePlaceholder(p.problemLatex) : p.problemLatex;

  const body = (
    <>
      <div className="text-[15px] leading-relaxed text-gray-900">
        <MathText text={text} />
      </div>
      {fig && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/math-images/${fig}`} alt="문제 그림" className="max-h-56 max-w-full" loading="lazy" />
      )}
    </>
  );

  return (
    <article
      data-testid={testId}
      className={`rounded-xl border bg-white shadow-sm overflow-hidden ${highlight ? "border-emerald-400 ring-1 ring-emerald-200" : "border-gray-200"} ${dimmed ? "opacity-60" : ""}`}
    >
      <header className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-b border-gray-100 min-h-[44px]">
        {lead}
        {number != null && number !== "" && <span className="text-xl font-bold text-gray-900 w-8 text-center shrink-0">{number}</span>}
        <span className="text-sm text-gray-700 truncate min-w-0" title={typeFull}>
          {typeName}
        </span>
        {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs shrink-0">{actions}</div>}
      </header>
      <div className="flex gap-3 px-3 py-3">
        <div className="w-14 shrink-0 flex flex-col items-center gap-1 text-[11px]">
          {diff && <span className={`w-full text-center rounded border px-1 py-0.5 font-medium ${DIFF_COLOR[diff] ?? ""}`}>{difficultyLabelOf(diff)}</span>}
          <span className="w-full text-center rounded border border-gray-200 bg-gray-50 px-1 py-0.5 text-gray-600">{choice ? "객관식" : "주관식"}</span>
          {side}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          {onBodyClick ? (
            <button type="button" onClick={onBodyClick} className="block w-full text-left space-y-2 rounded hover:bg-emerald-50/60 -m-1 p-1">
              {body}
            </button>
          ) : (
            body
          )}
          {children}
        </div>
      </div>
      {footer && <footer className="border-t border-gray-100 px-3 py-2 text-xs">{footer}</footer>}
    </article>
  );
}
