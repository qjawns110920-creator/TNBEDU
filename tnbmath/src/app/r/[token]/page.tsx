"use client";

// 학부모 리포트 화면(로그인 없이 링크로 열림, 휴대폰용). 30일 뒤 만료되거나 선생님이 끄면 열리지 않는다.
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PERIOD_WORD, periodLabel, type RateGroup, type StudentReport } from "@/lib/report-format";
import { downloadReportPdf } from "@/components/reports/ReportDownload";

function Bars({ rows, warnBelow = 60 }: { rows: RateGroup[]; warnBelow?: number }) {
  return (
    <ul className="space-y-2">
      {rows.map((g) => (
        <li key={g.name} className="text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-gray-700 truncate">{g.name}</span>
            <span className="shrink-0 text-gray-500">
              {g.rate}% <span className="text-xs">({g.correct}/{g.total})</span>
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-gray-100">
            <div className={`h-2 rounded-full ${g.rate < warnBelow ? "bg-red-500" : "bg-emerald-700"}`} style={{ width: `${Math.max(2, g.rate)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
      <h2 className="font-semibold text-gray-900">{title}</h2>
      {children}
    </section>
  );
}

export default function ReportLinkPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<{ report: StudentReport; expiresAt: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/report-view/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "리포트를 열지 못했어요.");
        setData(d);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "리포트를 열지 못했어요."));
  }, [token]);

  if (error)
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50">
        <p className="text-gray-600 text-center">{error}</p>
      </div>
    );
  if (!data) return <div className="min-h-screen flex items-center justify-center text-gray-400 bg-gray-50">불러오는 중...</div>;

  const r = data.report;
  const w = PERIOD_WORD[r.period.kind];
  const diff = r.accuracy.rate != null && r.accuracy.prevRate != null ? r.accuracy.rate - r.accuracy.prevRate : null;

  async function pdf() {
    setBusy(true);
    try {
      await downloadReportPdf([r], `${r.student.name}_${r.period.key}_${w.file}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-xl mx-auto p-4 space-y-4">
        <header className="pt-2">
          <p className="text-xs text-emerald-800 font-medium">T&amp;BEDU 수학 · {periodLabel(r.period)}</p>
          <h1 className="text-xl font-bold text-gray-900 mt-1">
            {r.student.name} 학생 {w.title}
          </h1>
          <p className="text-sm text-gray-500">
            {r.student.grade}
            {r.student.classes.length ? ` · ${r.student.classes.join(", ")}` : ""}
          </p>
        </header>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white rounded-2xl border border-gray-100 p-4">
            <p className="text-xs text-gray-500">정답률</p>
            <p className="text-2xl font-bold text-emerald-900">{r.accuracy.rate == null ? "-" : `${r.accuracy.rate}%`}</p>
            <p className="text-xs text-gray-500">
              {r.accuracy.total ? `${r.accuracy.correct}/${r.accuracy.total}문항` : "푼 문제 없음"}
              {diff != null && ` · ${w.prev}보다 ${diff >= 0 ? "+" : ""}${diff}%p`}
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-100 p-4">
            <p className="text-xs text-gray-500">숙제 완료</p>
            <p className="text-2xl font-bold text-emerald-900">{r.assignments.rate == null ? "-" : `${r.assignments.rate}%`}</p>
            <p className="text-xs text-gray-500">
              {r.assignments.assigned ? `${r.assignments.submitted}/${r.assignments.assigned}개 제출` : `${w.cur} 숙제 없음`}
            </p>
          </div>
        </div>

        <Card title="선생님 한마디">
          <p className="text-sm text-gray-800 whitespace-pre-line leading-relaxed">{r.comments.length ? r.comments.join("\n\n") : `${w.cur} 한마디가 아직 없어요.`}</p>
        </Card>

        <Card title="단원별 정답률">
          {r.units.length ? <Bars rows={r.units.slice(0, 8)} /> : <p className="text-sm text-gray-500">{w.cur} 푼 문제가 없어요.</p>}
          {r.weak.length > 0 && <p className="text-sm text-red-600">보완할 단원: {r.weak.map((u) => u.name).join(", ")}</p>}
        </Card>

        {r.frequentWrong.length > 0 && (
          <Card title="자주 틀린 유형">
            <ol className="text-sm space-y-1 list-decimal list-inside text-gray-800">
              {r.frequentWrong.map((t) => (
                <li key={t.name}>
                  {t.name} <span className="text-red-600 text-xs">({t.total}문항 중 {t.wrong}개 틀림)</span>
                </li>
              ))}
            </ol>
          </Card>
        )}

        {r.difficulties.length > 0 && (
          <Card title="난이도별 정답률">
            <Bars rows={r.difficulties} />
          </Card>
        )}

        <Card title={`${w.trend} 정답률`}>
          <div className="flex items-end gap-2 h-28">
            {r.trend.map((t) => (
              <div key={t.key} className="flex-1 flex flex-col items-center justify-end h-full">
                {t.rate != null && <span className="text-[11px] text-gray-600">{t.rate}%</span>}
                <div
                  className={`w-full max-w-8 rounded-t ${t.key === r.period.key ? "bg-emerald-700" : "bg-emerald-200"}`}
                  style={{ height: t.rate != null ? `${Math.max(3, t.rate * 0.8)}%` : 0 }}
                />
                <span className="text-[11px] text-gray-400 mt-1">{t.label}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title={`${w.cur} 숙제`}>
          {r.assignments.list.length === 0 ? (
            <p className="text-sm text-gray-500">{w.cur} 받은 숙제가 없어요.</p>
          ) : (
            <ul className="divide-y divide-gray-100 text-sm">
              {r.assignments.list.map((a, i) => (
                <li key={i} className="py-2 flex justify-between gap-3">
                  <span className="text-gray-800">{a.title}</span>
                  <span className={`shrink-0 ${a.submitted ? "text-gray-600" : "text-red-600"}`}>{a.submitted ? `${a.score}/${a.totalPoints}점` : "미제출"}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <button onClick={pdf} disabled={busy} className="w-full py-3 rounded-xl bg-emerald-700 text-white font-semibold disabled:opacity-50">
          {busy ? "만드는 중..." : "PDF로 저장하기"}
        </button>
        <p className="text-xs text-gray-400 text-center pb-6">
          이 링크는 {new Date(data.expiresAt).toLocaleDateString("ko-KR")}까지 볼 수 있어요. 학생 개인 정보이니 다른 사람에게 보내지 마세요.
        </p>
      </div>
    </div>
  );
}
