"use client";

// 학습지 휴지통: 지운 학습지를 30일 동안 보관한다. 되살리기 / 완전히 지우기.
import { useEffect, useState } from "react";
import type { WorksheetListRow } from "@/lib/worksheet-list";
import { daysLeftInTrash, shortDate, TRASH_DAYS } from "@/lib/worksheet-summary";

export default function WorksheetTrash({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<WorksheetListRow[] | null>(null);
  const [version, setVersion] = useState(0); // 바뀌면 다시 불러온다
  const load = () => setVersion((v) => v + 1);
  useEffect(() => {
    fetch("/api/worksheets?trash=1")
      .then((r) => r.json())
      .then((d) => setRows(d.worksheets ?? []))
      .catch(() => setRows([]));
  }, [version]);

  async function restore(r: WorksheetListRow) {
    const res = await fetch(`/api/worksheets/${r.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restore: true }),
    });
    if (!res.ok) return alert((await res.json().catch(() => ({}))).error || "되살리지 못했어요");
    load();
    onChanged();
  }
  async function purge(r: WorksheetListRow) {
    if (
      !confirm(
        `'${r.title}'을(를) 완전히 지울까요? 되돌릴 수 없어요.\n이 학습지로 낸 숙제가 있으면 그 숙제의 문제 보기·채점 화면에서 문항이 보이지 않게 됩니다.`
      )
    )
      return;
    const res = await fetch(`/api/worksheets/${r.id}?permanent=1`, { method: "DELETE" });
    if (!res.ok) return alert((await res.json().catch(() => ({}))).error || "지우지 못했어요");
    load();
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100">
      <p className="p-3 md:p-4 border-b border-gray-100 text-sm text-gray-500">
        지운 학습지는 {TRASH_DAYS}일 동안 여기 있다가 자동으로 완전히 지워져요. 숙제로 낸 적이 있는 학습지는 자동으로 지우지 않아요.
      </p>
      {rows === null ? (
        <div className="p-8 text-center text-gray-400">불러오는 중...</div>
      ) : rows.length === 0 ? (
        <div className="p-8 text-center text-gray-400">휴지통이 비어 있어요.</div>
      ) : (
        <ul className="divide-y divide-gray-100">
          {rows.map((r) => {
            const left = r.deletedAt ? daysLeftInTrash(r.deletedAt) : TRASH_DAYS;
            return (
              <li key={r.id} className="p-3 md:p-4 flex flex-wrap items-center gap-3" data-testid="trash-row">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-gray-800">{r.title}</p>
                  <p className="text-[13px] text-amber-700 mt-0.5">{r.summary}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    지운 날 {r.deletedAt ? shortDate(r.deletedAt) : "-"} · {left > 0 ? `${left}일 뒤 완전히 지워짐` : "오늘 정리 예정"}
                  </p>
                </div>
                <button onClick={() => restore(r)} className="px-3 py-1.5 text-sm rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 whitespace-nowrap">
                  되살리기
                </button>
                <button onClick={() => purge(r)} className="px-3 py-1.5 text-sm rounded-lg border border-red-200 text-red-600 hover:bg-red-50 whitespace-nowrap">
                  완전히 지우기
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
