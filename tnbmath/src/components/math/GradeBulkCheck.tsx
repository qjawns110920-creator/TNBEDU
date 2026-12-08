"use client";

import { useEffect, useState } from "react";
import MathText from "@/components/MathText";
import { runAutoType } from "@/lib/auto-type-client";

// 학년·유형 일괄 점검: 단원 이름과 학년·유형이 안 맞는 문제만 보여 주고, 체크한 것만
// 학년을 고치고(유형이 안 맞으면 지운 뒤) AI로 유형을 다시 붙인다.
interface Row {
  id: string;
  source: string | null;
  number: number | null;
  grade: string | null;
  unit: string | null;
  preview: string;
  fix: { grade: string; clearType: boolean; reasons: string[] };
  checked: boolean;
}

export default function GradeBulkCheck({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [scanned, setScanned] = useState(0);
  const [limited, setLimited] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState("");

  async function load() {
    setError("");
    try {
      const r = await fetch("/api/math-problems/grade-check");
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "목록을 불러오지 못했어요");
      setRows((d.problems as Omit<Row, "checked">[]).map((p) => ({ ...p, checked: true })));
      setScanned(d.scanned ?? 0);
      setLimited(!!d.limited);
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  async function apply() {
    const ids = (rows ?? []).filter((r) => r.checked).map((r) => r.id);
    if (!ids.length) return;
    setBusy(true);
    setError("");
    try {
      setLog("학년 고치는 중...");
      const res = await fetch("/api/math-problems/grade-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "바꾸지 못했어요");
      let msg = `${d.updated}문제의 학년·유형을 고쳤어요.`;
      const retype: string[] = d.retypeIds ?? [];
      if (retype.length) {
        setLog(`${msg} AI로 유형 다시 붙이는 중... (0/${retype.length})`);
        try {
          const t = await runAutoType({ ids: retype, onProgress: (done) => setLog(`${msg} AI로 유형 다시 붙이는 중... (${done}/${retype.length})`) });
          msg += ` 유형 ${t.updated}개를 다시 붙였어요${t.failed ? `, ${t.failed}개는 못 찾음(문제 고치기에서 골라 주세요)` : ""}.`;
        } catch (e) {
          msg += ` 유형 다시 붙이기는 실패했어요(${e instanceof Error ? e.message : "오류"}) — 'AI로 유형 붙이기'로 다시 해 주세요.`;
        }
      }
      setLog(msg);
      onSaved();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요.");
      setLog("");
    } finally {
      setBusy(false);
    }
  }

  const label = (r: Row) => [r.source, r.number != null ? `${r.number}번` : null].filter(Boolean).join(" ") || "출처 없음";
  const checkedCount = (rows ?? []).filter((r) => r.checked).length;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => !busy && onClose()}>
      <div
        className="bg-white rounded-2xl shadow-xl max-w-3xl w-full max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="학년·유형 점검"
      >
        <div className="flex items-center justify-between p-6 pb-3">
          <h3 className="text-lg font-bold text-gray-800">학년·유형 점검</h3>
          <button onClick={onClose} disabled={busy} className="text-gray-400 hover:text-gray-600 text-xl disabled:opacity-30" aria-label="닫기">
            ✕
          </button>
        </div>
        <div className="px-6 space-y-2 text-sm text-gray-600">
          <p>
            문제의 <b>단원 이름</b>으로 맞는 학년을 찾아, 저장된 <b>학년이나 유형이 다른</b>{" "}문제만 보여 드립니다(예: 학년 칸이 고1로 저장된 중2
            &quot;도형의 닮음&quot;). 체크한 문제만 학년을 고치고, 유형이 안 맞으면 AI로 유형을 다시 붙여요.
          </p>
          <p className="text-amber-700">
            바꾸기 전에 <b>관리 → 데이터 백업</b>을 먼저 해 두세요. 선생님이 직접 고른 유형도 다른 학년·단원이면 다시 붙으니, 그런 문제는 체크를 빼 주세요.
          </p>
          {error && <p className="text-red-600">{error}</p>}
          {rows && (
            <p>
              점검한 문제 {scanned}개{limited && "(최근 5000개까지만)"} · 고칠 후보 <b>{rows.length}</b>개
            </p>
          )}
          {log && <p className="text-emerald-800">{log}</p>}
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-3 space-y-2">
          {!rows && !error && <p className="text-sm text-gray-500 py-6 text-center">점검 중...</p>}
          {rows && rows.length === 0 && <p className="text-sm text-gray-500 py-6 text-center">학년·유형이 안 맞는 문제가 없어요. 👍</p>}
          {rows?.map((r, i) => (
            <label key={r.id} className="flex gap-2 border border-gray-200 rounded-xl p-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="mt-1"
                checked={r.checked}
                disabled={busy}
                onChange={(e) => setRows((all) => all && all.map((x, j) => (j === i ? { ...x, checked: e.target.checked } : x)))}
              />
              <span className="flex-1 min-w-0 space-y-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <b className="text-gray-800">{label(r)}</b>
                  {r.unit && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-xs">{r.unit}</span>}
                  <span className="text-xs text-gray-600">
                    {r.grade || "학년 없음"} → <b className="text-emerald-700">{r.fix.grade}</b>
                  </span>
                  {r.fix.reasons.map((x) => (
                    <span key={x} className="px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs">
                      {x}
                    </span>
                  ))}
                </span>
                <span className="block text-xs text-gray-500 truncate">
                  <MathText text={r.preview} />
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex items-center justify-end gap-2 p-4 border-t border-gray-100">
          {rows && rows.length > 0 && (
            <button
              onClick={() => {
                const all = rows.every((r) => r.checked);
                setRows(rows.map((r) => ({ ...r, checked: !all })));
              }}
              disabled={busy}
              className="mr-auto text-xs text-purple-700 hover:text-purple-900 disabled:opacity-50"
            >
              {rows.every((r) => r.checked) ? "모두 해제" : "모두 고르기"}
            </button>
          )}
          <button onClick={onClose} disabled={busy} className="px-4 py-2 text-sm text-gray-600 disabled:opacity-50">
            닫기
          </button>
          <button
            onClick={apply}
            disabled={busy || checkedCount === 0}
            className="px-4 py-2 text-sm rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {busy ? "고치는 중..." : `체크한 ${checkedCount}개 고치기`}
          </button>
        </div>
      </div>
    </div>
  );
}
