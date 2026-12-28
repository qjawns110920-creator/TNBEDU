"use client";

// 교재 주기 취소 확인 창. 학생별 학습 → 교재 탭, 수업 준비 → 교재 → 받은 학생 탭이 함께 쓴다.
// 브라우저 기본 확인 창은 버튼이 "확인/취소"라 '취소를 취소'처럼 헷갈려서, 버튼을 "빼기 / 취소하지 않기"로 둔 창을 쓴다.
import { useEffect, useState } from "react";
import { cancelBookMessage } from "@/lib/textbook";

export interface CancelTarget {
  assignmentId: string;
  studentId: string;
  bookTitle: string;
  studentName: string;
}

const url = (t: CancelTarget) => `/api/textbooks/assignments/${t.assignmentId}/students/${t.studentId}`;

// ask(대상) → 지워질 개수를 받아 창을 띄운다. 빼면 onDone(대상)
export function useCancelBook(onDone: (t: CancelTarget) => void) {
  const [target, setTarget] = useState<CancelTarget | null>(null);
  const [counts, setCounts] = useState<{ graded: number; wrongNotes: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ask(t: CancelTarget) {
    setTarget(t);
    setCounts(null);
    setError("");
    try {
      const r = await fetch(`${url(t)}?cancel=1`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "취소할 교재를 찾지 못했어요");
      setCounts({ graded: d.graded ?? 0, wrongNotes: d.wrongNotes ?? 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했어요");
    }
  }

  function close() {
    if (!busy) setTarget(null);
  }

  async function confirm() {
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(url(target), { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "교재 주기를 취소하지 못했어요");
      const t = target;
      setTarget(null);
      onDone(t);
    } catch (e) {
      setError(e instanceof Error ? e.message : "교재 주기를 취소하지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  const dialog = target ? <Dialog target={target} counts={counts} busy={busy} error={error} onClose={close} onConfirm={confirm} /> : null;
  return { ask, dialog };
}

function Dialog({ target, counts, busy, error, onClose, onConfirm }: { target: CancelTarget; counts: { graded: number; wrongNotes: number } | null; busy: boolean; error: string; onClose: () => void; onConfirm: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const lines = counts ? cancelBookMessage(target.bookTitle, target.studentName, counts.graded, counts.wrongNotes).split("\n") : [];
  const hasRecords = !!counts && (counts.graded > 0 || counts.wrongNotes > 0);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-label="교재 주기 취소" className="bg-white rounded-xl shadow-xl w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <p className="font-bold text-gray-900">교재 주기 취소</p>
        {!counts && !error && <p className="mt-3 text-sm text-gray-400">지워질 기록을 세는 중…</p>}
        {lines.length > 0 && (
          <div className="mt-3 space-y-1 text-sm" data-testid="cancel-book-message">
            <p className="text-gray-800">{lines[0]}</p>
            {lines.slice(1).map((l) => (
              <p key={l} className={hasRecords ? "text-rose-700 font-medium" : "text-gray-500"}>
                {l}
              </p>
            ))}
            <p className="text-xs text-gray-500 pt-1">교재는 그대로 남아서 다시 줄 수 있어요(진도는 처음부터). 이미 만든 오답학습지·오답 클리닉 숙제는 지워지지 않아요.</p>
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="px-4 py-2 rounded-lg border border-gray-300 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40">
            취소하지 않기
          </button>
          <button onClick={onConfirm} disabled={busy || !counts} className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-40">
            {busy ? "빼는 중…" : "빼기"}
          </button>
        </div>
      </div>
    </div>
  );
}
