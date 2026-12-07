"use client";

// 학생별 학습 → 유형분석: 한 달(또는 한 주) 동안 채점된 문항으로 단원·유형·난이도별 정답률.
// 계산은 학부모 리포트와 같은 것(/api/teacher/reports)을 쓴다.
import { useEffect, useState } from "react";
import { periodLabel, periodOf, shiftPeriod, type Period, type PeriodKind, type RateGroup, type StudentReport } from "@/lib/report-format";

function Bars({ title, rows, empty }: { title: string; rows: RateGroup[]; empty: string }) {
  return (
    <div className="rounded-xl border border-gray-200 p-4">
      <h4 className="font-semibold text-gray-900 mb-3">{title}</h4>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-400">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.name} className="text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-gray-700 truncate" title={r.name}>
                  {r.name}
                </span>
                <span className={`shrink-0 font-medium ${r.rate < 60 ? "text-rose-600" : r.rate >= 85 ? "text-emerald-700" : "text-gray-700"}`}>
                  {r.rate}% <span className="text-xs text-gray-400 font-normal">({r.correct}/{r.total})</span>
                </span>
              </div>
              <div className="h-2 rounded bg-gray-100 mt-1 overflow-hidden">
                <div className={`h-full ${r.rate < 60 ? "bg-rose-400" : r.rate >= 85 ? "bg-emerald-500" : "bg-amber-400"}`} style={{ width: `${r.rate}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function TypeAnalysis({ studentId }: { studentId: string }) {
  const [kind, setKind] = useState<PeriodKind>("month");
  const [period, setPeriod] = useState<Period>(() => periodOf("month", new Date()));
  const [report, setReport] = useState<StudentReport | null>(null);
  const [error, setError] = useState("");
  const [loadedKey, setLoadedKey] = useState(""); // 마지막으로 받은 학생·기간(지금과 다르면 불러오는 중)
  const key = `${studentId}|${period.kind}|${period.key}`;
  const loading = loadedKey !== key;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/teacher/reports?kind=${period.kind}&key=${period.key}&studentId=${studentId}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "불러오지 못했어요.");
        if (!cancelled) {
          setReport(d.reports?.[0] ?? null);
          setError("");
        }
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "오류"))
      .finally(() => !cancelled && setLoadedKey(`${studentId}|${period.kind}|${period.key}`));
    return () => {
      cancelled = true;
    };
  }, [studentId, period]);

  const changeKind = (k: PeriodKind) => {
    setKind(k);
    setPeriod(periodOf(k, new Date()));
  };
  const acc = report?.accuracy;
  const btn = "px-2.5 py-1 rounded-lg border border-gray-300 text-sm hover:bg-gray-50";

  return (
    <div className="p-4 space-y-4" data-testid="type-analysis">
      <div className="flex flex-wrap items-center gap-2">
        {(["month", "week"] as const).map((k) => (
          <button key={k} onClick={() => changeKind(k)} className={`${btn} ${kind === k ? "bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800" : ""}`}>
            {k === "month" ? "월간" : "주간"}
          </button>
        ))}
        <span className="mx-1" />
        <button onClick={() => setPeriod((p) => shiftPeriod(p, -1))} className={btn} aria-label="이전 기간">
          ◀
        </button>
        <span className="text-sm font-medium text-gray-800 min-w-[8rem] text-center">{periodLabel(period)}</span>
        <button onClick={() => setPeriod((p) => shiftPeriod(p, 1))} className={btn} aria-label="다음 기간">
          ▶
        </button>
        {loading && <span className="text-xs text-gray-400">불러오는 중…</span>}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {report && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
            <div className="rounded-xl bg-gray-50 p-3">
              <div className="text-xs text-gray-500">정답률</div>
              <div className="text-xl font-bold text-gray-900">{acc?.rate == null ? "-" : `${acc.rate}%`}</div>
              {acc?.prevRate != null && <div className="text-xs text-gray-400">지난 기간 {acc.prevRate}%</div>}
            </div>
            <div className="rounded-xl bg-gray-50 p-3">
              <div className="text-xs text-gray-500">채점한 문항</div>
              <div className="text-xl font-bold text-gray-900">{acc?.total ?? 0}</div>
            </div>
            <div className="rounded-xl bg-gray-50 p-3">
              <div className="text-xs text-gray-500">숙제 제출</div>
              <div className="text-xl font-bold text-gray-900">
                {report.assignments.submitted}/{report.assignments.assigned}
              </div>
            </div>
            <div className="rounded-xl bg-gray-50 p-3">
              <div className="text-xs text-gray-500">새 오답 / 복습 완료</div>
              <div className="text-xl font-bold text-gray-900">
                {report.wrongNotes.created} / {report.wrongNotes.resolved}
              </div>
            </div>
          </div>
          {(acc?.total ?? 0) === 0 ? (
            <p className="text-sm text-gray-400 py-6 text-center">이 기간에 채점된 문항이 없어요. 채점이 끝난 학습지만 셉니다.</p>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              <Bars title="유형별 정답률" rows={report.types} empty="유형이 붙은 문항이 없어요." />
              <Bars title="단원별 정답률" rows={report.units} empty="단원이 붙은 문항이 없어요." />
              <Bars title="난이도별 정답률" rows={report.difficulties} empty="난이도가 붙은 문항이 없어요." />
              <div className="rounded-xl border border-gray-200 p-4">
                <h4 className="font-semibold text-gray-900 mb-3">자주 틀린 유형</h4>
                {report.frequentWrong.length === 0 ? (
                  <p className="text-sm text-gray-400">자주 틀린 유형이 없어요.</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {report.frequentWrong.map((f) => (
                      <li key={f.name} className="flex justify-between gap-2">
                        <span className="text-gray-700 truncate">{f.name}</span>
                        <span className="shrink-0 text-rose-600">
                          {f.wrong}번 틀림 <span className="text-gray-400">/ {f.total}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
