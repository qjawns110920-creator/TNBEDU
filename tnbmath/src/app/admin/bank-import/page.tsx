"use client";

import { useState } from "react";
import Link from "next/link";
import MathText from "@/components/MathText";
import SourceDelete from "@/components/admin/SourceDelete";

// 관리자: 문제 묶음 파일(JSON) 가져오기. 미리 정리한 문제·정답·해설·학년·유형을 AI 비용 없이 한꺼번에 넣는다.
// ① 파일 고르기 → ② 검사(서버 dryRun, 그림 빼고) → 미리보기 → ③ 백업 확인 → 한 문항씩 넣기
type Raw = Record<string, unknown>;
interface Check {
  ok: boolean;
  error?: string;
  warnings?: string[];
  duplicateOf?: string | null;
  grade?: string | null;
  typeCode?: string | null;
}
type Phase = "idle" | "checking" | "ready" | "importing" | "done";

const CHUNK = 500;

export default function BankImportPage() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [items, setItems] = useState<Raw[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [error, setError] = useState("");
  const [backedUp, setBackedUp] = useState(false);
  const [progress, setProgress] = useState({ done: 0, created: 0, duplicate: 0, failed: [] as string[] });

  async function pick(file: File) {
    setError("");
    setPhase("checking");
    setFileName(file.name);
    setBackedUp(false);
    try {
      const data = JSON.parse(await file.text()) as { format?: string; items?: Raw[] };
      if (data.format !== "tnbmath-bank" || !Array.isArray(data.items)) throw new Error("문제 묶음 파일(tnbmath-bank)이 아니에요");
      const list = data.items;
      const out: Check[] = [];
      for (let i = 0; i < list.length; i += CHUNK) {
        // 검사에는 그림이 필요 없어서 빼고 보낸다(요청 크기 제한)
        const part = list
          .slice(i, i + CHUNK)
          .map(({ figure, ...rest }) => (figure ? { ...rest, figure: { base64: "", mime: (figure as Raw).mime } } : rest));
        const res = await fetch("/api/math-problems/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dryRun: true, items: part }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || `서버 응답 ${res.status}`);
        out.push(...(d.results as Check[]));
      }
      setItems(list);
      setChecks(out);
      setPhase("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "파일을 읽지 못했어요");
      setPhase("idle");
    }
  }

  async function run() {
    setPhase("importing");
    const p = { done: 0, created: 0, duplicate: 0, failed: [] as string[] };
    for (let i = 0; i < items.length; i++) {
      const c = checks[i];
      if (c.ok && !c.duplicateOf) {
        try {
          const res = await fetch("/api/math-problems/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ item: items[i] }),
          });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(d.error || `서버 응답 ${res.status}`);
          if (d.status === "duplicate") p.duplicate++;
          else p.created++;
        } catch (e) {
          p.failed.push(`${label(items[i], i)}: ${e instanceof Error ? e.message : "실패"}`);
        }
      }
      p.done = i + 1;
      setProgress({ ...p, failed: [...p.failed] });
    }
    setPhase("done");
  }

  const okCount = checks.filter((c) => c.ok && !c.duplicateOf).length;
  const dupCount = checks.filter((c) => c.ok && c.duplicateOf).length;
  const bad = checks.map((c, i) => ({ c, i })).filter(({ c }) => !c.ok);
  const warnCount = (w: string) => checks.filter((c) => c.ok && !c.duplicateOf && c.warnings?.some((x) => x.startsWith(w))).length;
  const byGrade = new Map<string, number>();
  for (const c of checks) if (c.ok && !c.duplicateOf) byGrade.set(c.grade ?? "학년 없음", (byGrade.get(c.grade ?? "학년 없음") ?? 0) + 1);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">문제 묶음 가져오기</h1>
        <p className="text-sm text-gray-500 mt-1">
          미리 정리한 문제 묶음 파일(.json)을 올리면 문제·정답·해설·학년·유형이 한꺼번에 문제은행에 들어가요. AI 비용은 들지 않아요.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 space-y-3">
        <label className="inline-block px-5 py-2.5 bg-emerald-700 text-white rounded-lg text-sm font-medium hover:bg-emerald-800 cursor-pointer">
          {phase === "checking" ? "검사 중..." : "묶음 파일 고르기"}
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            data-testid="bank-file"
            disabled={phase === "checking" || phase === "importing"}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) pick(f);
            }}
          />
        </label>
        {fileName && <p className="text-sm text-gray-600">{fileName}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      {(phase === "ready" || phase === "importing" || phase === "done") && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 space-y-4" data-testid="bank-summary">
          <div className="grid grid-cols-3 gap-3 text-center">
            <Stat label="넣을 문제" value={okCount} tone="text-emerald-700" />
            <Stat label="이미 있음(건너뜀)" value={dupCount} tone="text-gray-500" />
            <Stat label="오류(건너뜀)" value={bad.length} tone={bad.length ? "text-red-600" : "text-gray-500"} />
          </div>

          <div className="text-sm">
            <p className="font-medium text-gray-800 mb-1">학년별</p>
            <div className="flex flex-wrap gap-2">
              {[...byGrade.entries()].map(([g, n]) => (
                <span key={g} className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                  {g} {n}
                </span>
              ))}
            </div>
          </div>

          <ul className="text-sm text-gray-700 space-y-0.5">
            {["정답 없음", "해설 없음", "유형 없음", "학년 "].map((w) => {
              const n = warnCount(w);
              return n > 0 ? (
                <li key={w} className="text-amber-700">
                  ⚠ {w === "학년 " ? "학년을 유형에 맞춰 고침" : w} {n}문제
                </li>
              ) : null;
            })}
          </ul>

          {bad.length > 0 && (
            <details className="text-sm" open>
              <summary className="text-red-600 cursor-pointer">오류 {bad.length}개 보기</summary>
              <ul className="mt-1 space-y-0.5 text-red-700">
                {bad.slice(0, 50).map(({ c, i }) => (
                  <li key={i}>
                    {label(items[i], i)} — {c.error}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <details className="text-sm">
            <summary className="cursor-pointer text-gray-700">앞의 5문제 미리 보기</summary>
            <div className="mt-2 space-y-3">
              {items.slice(0, 5).map((it, i) => (
                <div key={i} className="border border-gray-100 rounded-lg p-3">
                  <p className="text-xs text-gray-500 mb-1">
                    {label(it, i)} · {checks[i]?.grade ?? "학년 없음"} · {checks[i]?.typeCode ?? "유형 없음"}
                  </p>
                  <MathText text={String(it.problemLatex ?? "")} />
                  <p className="text-xs text-gray-600 mt-2">
                    정답: <MathText text={String(it.answer ?? "없음")} />
                  </p>
                </div>
              ))}
            </div>
          </details>

          {phase === "ready" && (
            <div className="space-y-3 border-t border-gray-100 pt-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={backedUp} onChange={(e) => setBackedUp(e.target.checked)} data-testid="bank-backed-up" />
                <span>
                  넣기 전에 <Link href="/admin/backup" className="text-emerald-700 underline">데이터 백업</Link>을 받았어요
                </span>
              </label>
              <button
                onClick={run}
                disabled={!backedUp || okCount === 0}
                className="px-5 py-2.5 bg-emerald-700 text-white rounded-lg text-sm font-medium hover:bg-emerald-800 disabled:opacity-50"
              >
                {okCount}문제 넣기
              </button>
            </div>
          )}

          {(phase === "importing" || phase === "done") && (
            <div className="space-y-2 border-t border-gray-100 pt-4" data-testid="bank-progress">
              <div className="h-2 bg-gray-100 rounded">
                <div className="h-2 bg-emerald-600 rounded" style={{ width: `${(progress.done / Math.max(1, items.length)) * 100}%` }} />
              </div>
              <p className="text-sm text-gray-700">
                {phase === "done" ? "끝났어요 · " : `${progress.done}/${items.length} 처리 중 · `}
                넣음 {progress.created} · 이미 있음 {progress.duplicate} · 실패 {progress.failed.length}
              </p>
              {progress.failed.length > 0 && (
                <ul className="text-sm text-red-700 space-y-0.5">
                  {progress.failed.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              )}
              {phase === "done" && (
                <p className="text-sm text-gray-600">
                  실패한 문제가 있으면 같은 파일을 다시 올리세요. 이미 들어간 문제는 자동으로 건너뛰어요.{" "}
                  <Link href="/math-bank" className="text-emerald-700 underline">문제은행으로 가기</Link>
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <SourceDelete />
    </div>
  );
}

function label(it: Raw, i: number): string {
  const src = typeof it.source === "string" ? it.source : "출처 없음";
  return `${i + 1}. ${src}${typeof it.number === "number" ? ` ${it.number}번` : ""}`;
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg bg-gray-50 p-3">
      <p className={`text-2xl font-bold ${tone}`}>{value}</p>
      <p className="text-xs text-gray-500">{label}</p>
    </div>
  );
}
