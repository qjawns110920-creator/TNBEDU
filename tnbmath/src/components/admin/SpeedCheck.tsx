"use client";

// 관리 → 데이터 백업 아래 '속도 점검' 칸: 서버 위치와 DB까지 걸리는 시간을 보여 준다.
import { useState } from "react";

interface Result {
  serverRegionName: string;
  dbRegionName: string | null;
  dbMs: number;
  distance: "same" | "near" | "far";
  samples: number[];
}

const VERDICT: Record<Result["distance"], { text: string; cls: string }> = {
  same: { text: "서버와 DB가 같은 곳에 있어요. 좋아요.", cls: "text-emerald-700" },
  near: { text: "서버와 DB가 가까운 편이에요. 큰 문제는 없어요.", cls: "text-amber-700" },
  far: {
    text: "서버와 DB가 멀리 떨어져 있어요. 화면이 느린 가장 큰 이유일 수 있어요. 서버 위치를 DB 쪽으로 옮기면 빨라져요.",
    cls: "text-red-600",
  },
};

export default function SpeedCheck() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/speed");
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || `서버 응답 ${res.status}`);
      setResult(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "점검에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 space-y-3" data-testid="speed-check">
      <div>
        <h2 className="text-lg font-bold text-gray-900">속도 점검</h2>
        <p className="text-sm text-gray-500 mt-1">서버가 어디에 있고, DB까지 한 번 다녀오는 데 얼마나 걸리는지 잽니다. 데이터는 바뀌지 않아요.</p>
      </div>
      <button
        onClick={run}
        disabled={busy}
        className="px-4 py-2 bg-gray-800 text-white rounded-lg text-sm font-medium hover:bg-gray-900 disabled:opacity-50"
      >
        {busy ? "재는 중..." : "지금 재 보기"}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && (
        <div className="text-sm space-y-1">
          <p>
            서버 위치: <b>{result.serverRegionName}</b>
          </p>
          <p>
            DB 위치: <b>{result.dbRegionName ?? "주소에 적혀 있지 않음(아래 시간으로 판단)"}</b>
          </p>
          <p>
            DB 한 번 다녀오는 시간: <b data-testid="speed-ms">{result.dbMs}ms</b>{" "}
            <span className="text-gray-400">(5번: {result.samples.join(", ")}ms)</span>
          </p>
          <p className={VERDICT[result.distance].cls}>{VERDICT[result.distance].text}</p>
        </div>
      )}
    </div>
  );
}
