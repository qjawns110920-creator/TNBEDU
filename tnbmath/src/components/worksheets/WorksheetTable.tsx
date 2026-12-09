"use client";

// 학습지 목록 표: 초·중·고 버튼 + 분류 + 검색으로 거르고, 줄마다 학년·분류·요약 줄·만든 날·만든 사람,
// 미리보기(문제 보기), 숙제로 내기, ⋮(인쇄·분류 바꾸기·입학테스트용·복사·삭제).
import { assigneeLabel } from "@/lib/worksheet-assignees";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import MathText from "@/components/MathText";
import { answerView } from "@/lib/math-answer-view";
import type { WorksheetListRow } from "@/lib/worksheet-list";
import { schoolLevelOf, shortDate, WORKSHEET_CATEGORIES, type SchoolLevel } from "@/lib/worksheet-summary";

const LEVELS: (SchoolLevel | "")[] = ["", "초", "중", "고"];

export default function WorksheetTable({
  rows,
  loading,
  onAssign,
  onChanged,
}: {
  rows: WorksheetListRow[];
  loading: boolean;
  onAssign: (row: WorksheetListRow) => void;
  onChanged: () => void;
}) {
  const [level, setLevel] = useState<SchoolLevel | "">("");
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [preview, setPreview] = useState<WorksheetListRow | null>(null);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((r) => {
      if (level && schoolLevelOf(r.grade) !== level) return false;
      if (category && r.category !== category) return false;
      const hay = `${r.title} ${r.category ?? ""} ${r.summary} ${r.createdBy ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [rows, level, category, q]);

  async function patch(row: WorksheetListRow, body: object) {
    const res = await fetch(`/api/worksheets/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) onChanged();
    else alert((await res.json().catch(() => ({}))).error || "바꾸지 못했어요");
  }
  async function copy(row: WorksheetListRow) {
    const res = await fetch(`/api/worksheets/${row.id}/copy`, { method: "POST" });
    if (res.ok) onChanged();
    else alert((await res.json().catch(() => ({}))).error || "복사하지 못했어요");
  }
  async function remove(row: WorksheetListRow) {
    if (!confirm(`'${row.title}' 학습지를 휴지통으로 옮길까요?\n30일 안에는 휴지통에서 되살릴 수 있어요.`)) return;
    const res = await fetch(`/api/worksheets/${row.id}`, { method: "DELETE" });
    if (res.ok) onChanged();
    else alert((await res.json().catch(() => ({}))).error || "삭제하지 못했어요");
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100">
      {/* 거르기 */}
      <div className="p-3 md:p-4 flex flex-wrap items-center gap-2 border-b border-gray-100">
        <div className="flex gap-1" role="group" aria-label="학교급">
          {LEVELS.map((l) => (
            <button
              key={l || "all"}
              onClick={() => setLevel(l)}
              aria-pressed={level === l}
              className={`min-w-11 px-3 py-1.5 text-sm rounded-lg border ${
                level === l ? "border-emerald-600 bg-emerald-50 text-emerald-800 font-semibold" : "border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
            >
              {l || "전체"}
            </button>
          ))}
        </div>
        <select
          aria-label="분류로 거르기"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-gray-700"
        >
          <option value="">분류 전체</option>
          {WORKSHEET_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="학습지 이름, 단원, 만든 사람"
          aria-label="학습지 검색"
          className="flex-1 min-w-[160px] border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
        />
        <span className="text-xs text-gray-400">{loading ? "" : `${shown.length} / ${rows.length}개`}</span>
      </div>

      {loading ? (
        <div className="p-8 text-center text-gray-400">불러오는 중...</div>
      ) : rows.length === 0 ? (
        <div className="p-8 text-center text-gray-400">아직 학습지가 없어요. &quot;+ 학습지 만들기&quot;로 시작하세요.</div>
      ) : shown.length === 0 ? (
        <div className="p-8 text-center text-gray-400">조건에 맞는 학습지가 없어요.</div>
      ) : (
        <table className="w-full text-sm">
          <thead className="hidden md:table-header-group">
            <tr className="text-xs text-gray-500 border-b border-gray-100">
              <th className="py-2.5 px-3 font-medium text-center w-20">학년</th>
              <th className="py-2.5 px-3 font-medium text-center w-24">분류</th>
              <th className="py-2.5 px-3 font-medium text-left">학습지</th>
              <th className="py-2.5 px-3 font-medium text-center w-24">만든 날</th>
              <th className="py-2.5 px-3 font-medium text-center w-24">만든 사람</th>
              <th className="py-2.5 px-3 font-medium text-center w-20 whitespace-nowrap">미리보기</th>
              <th className="py-2.5 px-3 font-medium text-center w-32">출제</th>
              <th className="py-2.5 px-1 w-10">
                <span className="sr-only">더보기</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((r) => (
              <tr key={r.id} className="hover:bg-gray-50/60 flex flex-wrap items-center md:table-row px-3 py-3 md:p-0" data-testid="worksheet-row">
                <td className={`md:py-3.5 md:px-3 md:text-center text-gray-700 order-1 mr-2 md:mr-0 ${r.grade ? "" : "hidden md:table-cell"}`}>{r.grade ?? "-"}</td>
                <td className={`md:py-3.5 md:px-3 md:text-center order-1 mr-2 md:mr-0 ${r.category ? "" : "hidden md:table-cell"}`}>
                  {r.category ? (
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs">{r.category}</span>
                  ) : (
                    <span className="text-gray-300 text-xs">-</span>
                  )}
                </td>
                <td className="md:py-3.5 md:px-3 order-2 w-full md:w-auto mt-1 md:mt-0">
                  <button onClick={() => setPreview(r)} className="text-left">
                    <span className="font-medium text-gray-900 hover:underline">{r.title}</span>
                    {r.isPlacement && <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 align-middle">입학테스트용</span>}
                  </button>
                  <p className="text-[13px] text-amber-700 mt-0.5">{r.summary}</p>
                </td>
                <td className="md:py-3.5 md:px-3 md:text-center text-gray-500 text-xs md:text-sm order-1 ml-auto md:ml-0">{shortDate(r.createdAt)}</td>
                <td className="hidden md:table-cell py-3.5 px-3 text-center text-gray-500">{r.createdBy ?? "-"}</td>
                <td className="md:py-3.5 md:px-3 md:text-center order-3 mt-2 md:mt-0 mr-2 md:mr-0">
                  <button
                    onClick={() => setPreview(r)}
                    className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                    aria-label={`${r.title} 미리보기`}
                    title="미리보기"
                  >
                    🔍<span className="md:hidden ml-1 text-xs">미리보기</span>
                  </button>
                </td>
                <td className="md:py-3.5 md:px-3 md:text-center order-3 mt-2 md:mt-0">
                  <button
                    onClick={() => onAssign(r)}
                    title={r.assignees.length ? `받은 학생: ${r.assignees.join(", ")}` : "학생을 골라 숙제로 내요"}
                    data-testid="assign-btn"
                    className={`px-3 py-1.5 rounded-lg border whitespace-nowrap max-w-[9rem] truncate ${
                      r.assignees.length ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : "border-gray-300 text-gray-800 hover:bg-gray-50"
                    }`}
                  >
                    {assigneeLabel(r.assignees)}
                  </button>
                </td>
                <td className="md:py-3.5 md:px-1 relative order-3 mt-2 md:mt-0 ml-auto md:ml-0">
                  <RowMenu
                    open={menuFor === r.id}
                    onToggle={(v) => setMenuFor(v ? r.id : null)}
                    row={r}
                    onCategory={(c) => patch(r, { category: c })}
                    onPlacement={() => patch(r, { isPlacement: !r.isPlacement })}
                    onCopy={() => copy(r)}
                    onDelete={() => remove(r)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {preview && <PreviewModal row={preview} onClose={() => setPreview(null)} onAssign={() => (setPreview(null), onAssign(preview))} />}
    </div>
  );
}

// ⋮ 더보기: 자주 안 쓰는 일
function RowMenu({
  open,
  onToggle,
  row,
  onCategory,
  onPlacement,
  onCopy,
  onDelete,
}: {
  open: boolean;
  onToggle: (v: boolean) => void;
  row: WorksheetListRow;
  onCategory: (c: string | null) => void;
  onPlacement: () => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onToggle(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onToggle(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open, onToggle]);
  const item = "block w-full text-left px-3 py-2 text-sm hover:bg-gray-50";
  const run = (f: () => void) => () => {
    onToggle(false);
    f();
  };
  return (
    <div ref={ref} className="relative inline-block">
      <button
        onClick={() => onToggle(!open)}
        aria-label={`${row.title} 더보기`}
        aria-expanded={open}
        className="w-8 h-8 rounded-lg text-gray-500 hover:bg-gray-100 text-lg leading-none"
      >
        ⋮
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-9 z-20 w-48 bg-white border border-gray-200 rounded-lg shadow-lg py-1">
          <Link role="menuitem" href={`/worksheets/${row.id}/print`} className={item}>
            인쇄하기
          </Link>
          <Link role="menuitem" href={`/worksheets/${row.id}/print?sheet=answers`} className={item}>
            답안지 인쇄
          </Link>
          <label className="block px-3 py-2 text-sm">
            <span className="text-gray-500 text-xs">분류 바꾸기</span>
            <select
              value={row.category ?? ""}
              onChange={(e) => {
                onToggle(false);
                onCategory(e.target.value || null);
              }}
              className="mt-1 w-full border border-gray-200 rounded px-2 py-1 text-sm"
              aria-label="분류 바꾸기"
            >
              <option value="">분류 없음</option>
              {WORKSHEET_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <button role="menuitem" onClick={run(onPlacement)} className={item} title="입학테스트 화면에서 이 학습지로 응시를 시작할 수 있게 합니다">
            {row.isPlacement ? "입학테스트용 해제" : "입학테스트용으로"}
          </button>
          <button role="menuitem" onClick={run(onCopy)} className={item}>
            복사하기
          </button>
          <button role="menuitem" onClick={run(onDelete)} className={`${item} text-red-600`}>
            삭제
          </button>
        </div>
      )}
    </div>
  );
}

interface PreviewItem {
  number: number;
  answer: string;
  points: number;
  problemLatex: string | null;
  figureImageId: string | null;
}

// 미리보기: 문제를 순서대로 훑어본다(인쇄 화면과 같은 자료)
function PreviewModal({ row, onClose, onAssign }: { row: WorksheetListRow; onClose: () => void; onAssign: () => void }) {
  const [items, setItems] = useState<PreviewItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch(`/api/worksheets/${row.id}/print`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "불러오지 못했어요");
        setItems(d.items);
      })
      .catch((e) => setError(e.message));
  }, [row.id]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start md:items-center justify-center p-2 md:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`${row.title} 미리보기`}
        className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-gray-100 flex items-start gap-3">
          <div className="min-w-0">
            <p className="font-bold text-gray-900">{row.title}</p>
            <p className="text-xs text-amber-700 mt-0.5">{row.summary}</p>
          </div>
          <button onClick={onClose} className="ml-auto text-gray-400 hover:text-gray-700 text-xl leading-none p-1" aria-label="미리보기 닫기">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto p-4 space-y-4">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!items && !error && <p className="text-sm text-gray-400">불러오는 중...</p>}
          {items?.map((it) => (
            <div key={it.number} className="flex gap-3 text-sm">
              <span className="font-bold text-gray-700 w-6 shrink-0">{it.number}.</span>
              <div className="min-w-0 flex-1 space-y-1">
                {it.problemLatex ? (
                  <MathText text={it.problemLatex.replace(/\[그림\]\n?/g, "")} />
                ) : (
                  <span className="text-gray-400">종이 문제지 문항(본문 없음)</span>
                )}
                {it.figureImageId && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/math-images/${it.figureImageId}`} alt={`${it.number}번 그림`} className="max-h-48" loading="lazy" />
                )}
                <p className="text-xs text-gray-400">
                  정답 <MathText text={answerView(it.answer)} /> · {it.points}점
                </p>
              </div>
            </div>
          ))}
        </div>
        <div className="p-3 border-t border-gray-100 flex justify-end gap-2">
          <Link href={`/worksheets/${row.id}/print`} className="px-3 py-2 text-sm rounded-lg border border-gray-300 hover:bg-gray-50">
            인쇄하기
          </Link>
          <button onClick={onAssign} className="px-3 py-2 text-sm rounded-lg bg-emerald-700 text-white hover:bg-emerald-800">
            출제하기
          </button>
        </div>
      </div>
    </div>
  );
}
