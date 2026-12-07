"use client";

import { useEffect, useRef, useState } from "react";
import { autoFitRect, cropImageRect, inspectFigure, loadImage } from "@/lib/figure-autofit";

// 이미 올린 문제의 그림을 한꺼번에 점검: 문제마다 원본에서 자동 맞추기를 해 보고,
// 지금 그림이 비었거나 / 글 줄이 섞였거나 / 모양이 크게 다른(잘렸을 수 있는) 것만 보여 준다.
// 선생님이 체크한 것만 바꾼다. AI 호출 없음(픽셀 계산만).

interface Row {
  id: string;
  source: string | null;
  number: number | null;
  cropImageId: string;
  figureImageId: string;
  figureRedrawImageId: string | null;
  useFigureRedraw: boolean;
}

interface Found {
  row: Row;
  reasons: string[];
  proposed: { base64: string; mime: "image/jpeg"; width: number; height: number };
  checked: boolean;
  status?: "saved" | "error";
}

const SHAPE_DIFF = 1.3; // 가로세로 비율이 이만큼 넘게 다르면 "범위가 다름"

export default function FigureBulkCheck({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [limited, setLimited] = useState(false);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [notFound, setNotFound] = useState(0);
  const [found, setFound] = useState<Found[]>([]);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const stopRef = useRef(false);

  // 점검할 문제 목록(바꾼 뒤에는 새 그림 주소로 다시 받아 와야 다시 점검이 맞게 된다)
  async function loadRows(): Promise<Row[] | null> {
    try {
      const r = await fetch("/api/math-problems/figure-check");
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "목록을 불러오지 못했어요");
      setRows(d.problems);
      setLimited(!!d.limited);
      return d.problems;
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요.");
      return null;
    }
  }

  useEffect(() => {
    loadRows();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !running && !saving && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, running, saving]);

  async function run() {
    const list = finished ? await loadRows() : rows;
    if (!list) return;
    stopRef.current = false;
    setRunning(true);
    setFinished(false);
    setFound([]);
    setDone(0);
    setNotFound(0);
    for (const row of list) {
      if (stopRef.current) break;
      try {
        const [crop, fig] = await Promise.all([
          loadImage(`/api/math-images/${row.cropImageId}`),
          loadImage(`/api/math-images/${row.figureImageId}`),
        ]);
        const rect = autoFitRect(crop);
        if (!rect) {
          setNotFound((n) => n + 1);
        } else {
          const now = inspectFigure(fig);
          const reasons: string[] = [];
          if (now.blank) reasons.push("그림이 비어 있음");
          else {
            if (now.hasText) reasons.push("문제 글·선지가 섞여 있음");
            const arNow = fig.naturalWidth / fig.naturalHeight;
            const arNew =
              ((rect.x1 - rect.x0) * crop.naturalWidth) / ((rect.y1 - rect.y0) * crop.naturalHeight);
            if (Math.max(arNow / arNew, arNew / arNow) > SHAPE_DIFF) reasons.push("범위가 다름(잘렸을 수 있음)");
          }
          const proposed = reasons.length ? cropImageRect(crop, rect) : null;
          if (proposed) setFound((f) => [...f, { row, reasons, proposed, checked: !row.useFigureRedraw }]);
        }
      } catch {
        setNotFound((n) => n + 1);
      }
      setDone((d) => d + 1);
    }
    setRunning(false);
    setFinished(true);
  }

  async function apply() {
    setSaving(true);
    let changed = 0;
    for (let i = 0; i < found.length; i++) {
      const f = found[i];
      if (!f.checked || f.status === "saved") continue;
      let status: Found["status"] = "error";
      try {
        const res = await fetch(`/api/math-problems/${f.row.id}/images`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ figure: f.proposed }),
        });
        if (res.ok) {
          status = "saved";
          changed++;
        }
      } catch {
        // 아래에서 실패로 표시
      }
      setFound((all) => all.map((x, j) => (j === i ? { ...x, status } : x)));
    }
    setSaving(false);
    if (changed > 0) onSaved();
  }

  const label = (r: Row) => [r.source, r.number != null ? `${r.number}번` : null].filter(Boolean).join(" ") || "출처 없음";
  const checkedCount = found.filter((f) => f.checked && f.status !== "saved").length;
  const busy = running || saving;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => !busy && onClose()}>
      <div
        className="bg-white rounded-2xl shadow-xl max-w-4xl w-full max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="그림 일괄 점검"
      >
        <div className="flex items-center justify-between p-6 pb-3">
          <h3 className="text-lg font-bold text-gray-800">그림 일괄 점검</h3>
          <button onClick={onClose} disabled={busy} className="text-gray-400 hover:text-gray-600 text-xl disabled:opacity-30" aria-label="닫기">
            ✕
          </button>
        </div>

        <div className="px-6 space-y-2 text-sm text-gray-600">
          <p>
            그림이 있는 문제마다 원본에서 그림 위치를 다시 찾아 보고, <b>그림이 비었거나 · 문제 글·선지가 섞였거나 · 범위가
            다른</b> 문제만 보여 드립니다. AI를 쓰지 않아 비용이 들지 않습니다.
          </p>
          <p className="text-amber-700">
            바꾸면 이전 그림과 그 문제의 AI 새 그림은 지워집니다. 바꾸기 전에 <b>관리 → 데이터 백업</b>을 먼저 해 두세요.
          </p>
          {error && <p className="text-red-600">{error}</p>}
          {rows && (
            <p>
              점검할 문제 <b>{rows.length}</b>개{limited && " (최근 2000개까지만)"}
              {(running || finished) && (
                <>
                  {" "}· 점검 {done}/{rows.length} · 고칠 후보 <b>{found.length}</b>개
                  {notFound > 0 && ` · 자동으로 못 찾음 ${notFound}개(그대로 둠)`}
                </>
              )}
            </p>
          )}
          {(running || finished) && rows && rows.length > 0 && (
            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-600 transition-all" style={{ width: `${(done / rows.length) * 100}%` }} />
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-3 space-y-3">
          {finished && found.length === 0 && <p className="text-sm text-gray-500 py-6 text-center">고칠 그림이 없어요. 👍</p>}
          {found.map((f, i) => (
            <div key={f.row.id} className="border border-gray-200 rounded-xl p-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={f.checked}
                  disabled={busy || f.status === "saved"}
                  onChange={(e) => setFound((all) => all.map((x, j) => (j === i ? { ...x, checked: e.target.checked } : x)))}
                />
                <span className="font-medium text-gray-800">{label(f.row)}</span>
                {f.reasons.map((r) => (
                  <span key={r} className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs">
                    {r}
                  </span>
                ))}
                {f.row.useFigureRedraw && (
                  <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-xs">AI 새 그림 쓰는 중(기본 체크 해제)</span>
                )}
                {f.status === "saved" && <span className="ml-auto text-emerald-700 text-xs">바꿈 ✓</span>}
                {f.status === "error" && <span className="ml-auto text-red-600 text-xs">실패</span>}
              </label>
              <div className="grid grid-cols-2 gap-3 mt-2">
                <figure className="text-xs text-gray-500">
                  <figcaption className="mb-1">지금 그림</figcaption>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/math-images/${f.row.figureImageId}`} alt="지금 그림" className="max-h-56 max-w-full border border-gray-100" />
                </figure>
                <figure className="text-xs text-gray-500">
                  <figcaption className="mb-1">바꿀 그림(자동)</figcaption>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`data:image/jpeg;base64,${f.proposed.base64}`}
                    alt="바꿀 그림"
                    className="max-h-56 max-w-full border border-emerald-200"
                  />
                </figure>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t border-gray-100">
          {running ? (
            <button onClick={() => (stopRef.current = true)} className="px-4 py-2 text-sm text-gray-600">
              점검 멈추기
            </button>
          ) : (
            <button
              onClick={run}
              disabled={!rows || rows.length === 0 || saving}
              className="mr-auto px-4 py-2 text-sm rounded-lg border border-emerald-700 text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
            >
              {finished ? "다시 점검" : "점검 시작"}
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
            {saving ? "바꾸는 중..." : `체크한 ${checkedCount}개 바꾸기`}
          </button>
        </div>
      </div>
    </div>
  );
}
