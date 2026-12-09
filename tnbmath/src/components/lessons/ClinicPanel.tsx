"use client";

// 학생별 학습 → 오답 클리닉: 복습 안 한 오답을 모아 쌍둥이·같은 유형 문제로 학습지를 만들고 그 학생에게 숙제로 낸다.
// 고르는 규칙: src/lib/wrong-clinic.ts, 서버: /api/students/[id]/clinic
import { useCallback, useEffect, useState } from "react";
import MathText from "@/components/MathText";
import VariantPanel from "@/components/math/VariantPanel";
import { findMathType } from "@/lib/math-types";
import { CLINIC_PERIODS, DEFAULT_CLINIC_PERIOD, DEFAULT_PER_WRONG, type ClinicPeriod } from "@/lib/wrong-clinic";

interface Prob {
  id: string;
  problemLatex: string;
  answer: string | null;
  unit: string | null;
  typeCode: string | null;
  difficulty: string | null;
  figureImageId: string | null;
}
interface Group {
  sourceId: string;
  answerIds: string[];
  picks: { id: string; kind: "twin" | "similar" }[];
  short: number;
  source: Prob;
  problems: Prob[];
}
interface Plan {
  student: { id: string; name: string; grade: string };
  classes: { id: string; name: string }[];
  wrongCount: number;
  skipped: number;
  groups: Group[];
}

const firstLine = (s: string) => s.replace(/\[그림[^\]]*\]/g, "").split("\n").find((l) => l.trim()) ?? "";
const typeName = (code: string | null) => findMathType(code)?.type.name ?? "유형 없음";

export default function ClinicPanel({ studentId, onMade }: { studentId: string; onMade?: () => void }) {
  const [period, setPeriod] = useState<ClinicPeriod>(DEFAULT_CLINIC_PERIOD);
  const [per, setPer] = useState(DEFAULT_PER_WRONG);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [removed, setRemoved] = useState<Set<string>>(new Set()); // 선생님이 뺀 문제
  const [classId, setClassId] = useState("");
  const [title, setTitle] = useState("");
  const [variantFor, setVariantFor] = useState<string | null>(null); // AI 변형 칸을 연 오답(원래 문제 id)
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<{ worksheetId: string; count: number } | null>(null);
  const [bulk, setBulk] = useState<{ busy: boolean; results?: { studentId: string; name: string; count: number; worksheetId?: string; note?: string }[] }>({ busy: false });

  async function makeForClass() {
    const cls = plan?.classes.find((c) => c.id === classId);
    if (!cls || !confirm(`${cls.name} 학생 모두에게 각자의 오답 클리닉(${CLINIC_PERIODS.find((p) => p.value === period)?.label}, 오답 하나당 ${per}문제)을 만들어 숙제로 낼까요?`)) return;
    setBulk({ busy: true });
    setError("");
    try {
      const r = await fetch(`/api/classes/${cls.id}/clinic`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ period, per }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "만들지 못했어요.");
      setBulk({ busy: false, results: d.results });
      onMade?.();
      load();
    } catch (e) {
      setBulk({ busy: false });
      setError(e instanceof Error ? e.message : "오류");
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/students/${studentId}/clinic?period=${period}&per=${per}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "불러오지 못했어요.");
      setPlan(d);
      setRemoved(new Set());
      setClassId((c) => (d.classes.some((x: { id: string }) => x.id === c) ? c : (d.classes[0]?.id ?? "")));
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류");
    } finally {
      setLoading(false);
    }
  }, [studentId, period, per]);
  useEffect(() => {
    setMade(null);
    load();
  }, [load]);

  const kept = (g: Group) => g.problems.filter((p) => !removed.has(p.id));
  const total = plan ? plan.groups.reduce((s, g) => s + kept(g).length, 0) : 0;

  async function save() {
    if (!plan) return;
    setSaving(true);
    setError("");
    try {
      const r = await fetch(`/api/students/${studentId}/clinic`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId,
          title: title.trim() || undefined,
          groups: plan.groups.map((g) => ({ answerIds: g.answerIds, problemIds: kept(g).map((p) => p.id) })).filter((g) => g.problemIds.length),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "만들지 못했어요.");
      setMade({ worksheetId: d.worksheetId, count: d.count });
      onMade?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="p-4 space-y-4" data-testid="clinic-panel">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">
          오답 기간
          <select value={period} onChange={(e) => setPeriod(e.target.value as ClinicPeriod)} aria-label="오답 기간" className="border border-gray-300 rounded-lg px-2 py-1">
            {CLINIC_PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          오답 하나당
          <select value={per} onChange={(e) => setPer(Number(e.target.value))} aria-label="오답 하나당 문제 수" className="border border-gray-300 rounded-lg px-2 py-1">
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n}문제
              </option>
            ))}
          </select>
        </label>
        <span className="text-xs text-gray-500">복습 안 한 오답만 모아요. 쌍둥이·AI 변형을 먼저, 모자라면 같은 유형 문제로 채워요(이미 푼 문제는 빼요).</span>
      </div>

      {plan && plan.classes.length > 0 && (
        <div className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 flex flex-wrap items-center gap-2">
          반 전체 한 번에:
          <button onClick={makeForClass} disabled={bulk.busy || !classId} className="px-2.5 py-1 rounded-lg border border-emerald-400 text-emerald-800 bg-white hover:bg-emerald-50 disabled:opacity-50" data-testid="clinic-class">
            {bulk.busy ? "만드는 중…(학생 수만큼 걸려요)" : `${plan.classes.find((c) => c.id === classId)?.name ?? "반"} 학생 모두 만들기`}
          </button>
          <span>학생마다 자기 오답으로 따로 만들어 각자에게 숙제로 내요(미리보기 없이 위 기간·개수로).</span>
          {bulk.results && (
            <ul className="w-full mt-1 space-y-0.5" data-testid="clinic-class-results">
              {bulk.results.map((r) => (
                <li key={r.studentId}>
                  {r.name}:{" "}
                  {r.worksheetId ? (
                    <a href={`/worksheets/${r.worksheetId}/print`} target="_blank" rel="noreferrer" className="underline text-emerald-800">
                      {r.count}문제 만듦
                    </a>
                  ) : (
                    <span className="text-gray-500">{r.note}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {loading && <p className="text-sm text-gray-400">불러오는 중…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {plan && !loading && (
        <>
          <p className="text-sm text-gray-800" data-testid="clinic-summary">
            복습 안 한 오답 <b>{plan.wrongCount}</b>개 → 클리닉 <b>{total}</b>문제
            {plan.skipped > 0 && <span className="text-xs text-gray-500"> · 정답만 입력한 학습지의 오답 {plan.skipped}개는 문제가 없어 빠져요</span>}
          </p>
          {plan.groups.length === 0 ? (
            <p className="text-sm text-gray-400 py-6 text-center">이 기간에 복습 안 한 오답이 없어요.</p>
          ) : (
            <ol className="space-y-3">
              {plan.groups.map((g, gi) => (
                <li key={g.sourceId} className="rounded-xl border border-gray-200" data-testid="clinic-group">
                  <div className="px-3 py-2 bg-rose-50 rounded-t-xl text-sm flex flex-wrap gap-x-2 items-baseline">
                    <span className="font-semibold text-rose-700">오답 {gi + 1}</span>
                    <span className="text-xs text-gray-500">
                      {typeName(g.source.typeCode)} · {g.source.difficulty ?? "난이도 없음"}
                      {g.answerIds.length > 1 && ` · ${g.answerIds.length}번 틀림`}
                    </span>
                    <span className="w-full truncate text-gray-700">
                      <MathText text={firstLine(g.source.problemLatex)} />
                    </span>
                  </div>
                  <ul className="divide-y divide-gray-100">
                    {g.problems.map((p) => {
                      const off = removed.has(p.id);
                      const kind = g.picks.find((x) => x.id === p.id)?.kind;
                      return (
                        <li key={p.id} className={`px-3 py-2 flex gap-2 items-start text-sm ${off ? "opacity-40" : ""}`}>
                          <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded ${kind === "twin" ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800"}`}>
                            {kind === "twin" ? "쌍둥이" : "같은 유형"}
                          </span>
                          <span className="flex-1 min-w-0">
                            <MathText text={firstLine(p.problemLatex)} />
                            <span className="text-xs text-gray-400"> · {p.difficulty ?? "-"}</span>
                          </span>
                          <button
                            onClick={() => setRemoved((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })}
                            className="shrink-0 text-xs text-gray-500 hover:text-gray-900 underline"
                          >
                            {off ? "다시 넣기" : "빼기"}
                          </button>
                        </li>
                      );
                    })}
                    {g.short > 0 && (
                      <li className="px-3 py-2 text-xs text-amber-800 bg-amber-50 rounded-b-xl" data-testid="clinic-short">
                        {g.short}문제 모자라요(문제은행에 쌍둥이·같은 유형 문제가 부족).{" "}
                        <button onClick={() => setVariantFor(variantFor === g.sourceId ? null : g.sourceId)} className="underline text-violet-700">
                          {variantFor === g.sourceId ? "AI 변형 닫기" : "AI 변형으로 채우기"}
                        </button>
                        {variantFor === g.sourceId && (
                          <div className="mt-2 text-sm text-gray-900">
                            <VariantPanel
                              problemId={g.sourceId}
                              originalLatex={g.source.problemLatex}
                              originalFigureId={g.source.figureImageId}
                              saveLabel="저장하고 클리닉에 넣기"
                              onSaved={() => {
                                setVariantFor(null);
                                load();
                              }}
                            />
                          </div>
                        )}
                      </li>
                    )}
                  </ul>
                </li>
              ))}
            </ol>
          )}

          {total > 0 && !made && (
            <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`[오답 클리닉] ${plan.student.name}`} aria-label="클리닉 학습지 제목" className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-64" />
              {plan.classes.length > 1 && (
                <select value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="숙제를 낼 반" className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm">
                  {plan.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <button onClick={save} disabled={saving || !classId} className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50">
                {saving ? "만드는 중…" : `${total}문제로 만들고 ${plan.student.name}에게 숙제 내기`}
              </button>
              {!classId && <span className="text-xs text-red-600">이 학생이 들어 있는 반이 없어 숙제를 낼 수 없어요.</span>}
              <span className="text-xs text-gray-500">배점은 100점 자동 · 클리닉 문제를 모두 맞히면 원래 오답이 복습 완료돼요</span>
            </div>
          )}
          {made && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm flex flex-wrap items-center gap-3" data-testid="clinic-made">
              <span className="text-emerald-900">
                {made.count}문제 클리닉을 만들어 {plan.student.name}에게 숙제로 냈어요.
              </span>
              <a href={`/worksheets/${made.worksheetId}/print`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-gray-800 text-white">
                인쇄하기
              </a>
              <button onClick={() => { setMade(null); load(); }} className="underline text-gray-600">
                새로 만들기
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
