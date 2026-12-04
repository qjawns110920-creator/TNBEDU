"use client";

import { useState } from "react";
import {
  PERIOD_WORD,
  periodLabel,
  periodOf,
  reportsToCsv,
  shiftPeriod,
  type Period,
  type PeriodKind,
  type StudentReport,
} from "@/lib/report-format";

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 고를 수 있는 기간: 주간은 이번 주와 지난 11주(기본: 지난주 — 월요일에 지난주 리포트를 보내는 흐름),
// 월간은 이번 달과 지난 11달(기본: 이번 달)
export function periodOptions(kind: PeriodKind, now = new Date()): { options: Period[]; initial: Period } {
  const cur = periodOf(kind, now);
  const options = Array.from({ length: 12 }, (_, i) => shiftPeriod(cur, -i));
  return { options, initial: kind === "week" ? options[1] : options[0] };
}

export async function fetchReports(period: Period, target: { studentId?: string; classId?: string }): Promise<StudentReport[]> {
  const q = new URLSearchParams({ kind: period.kind, key: period.key, ...target } as Record<string, string>);
  const res = await fetch(`/api/teacher/reports?${q}`);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || "리포트를 불러오지 못했어요.");
  if (!d.reports?.length) throw new Error("이 반에 학생이 없어요.");
  return d.reports;
}

export async function downloadReportPdf(reports: StudentReport[], fileName: string) {
  // PDF 라이브러리는 필요할 때만 불러온다
  const [{ pdf }, { default: ParentReportPDF }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/components/pdf/ParentReportPDF"),
  ]);
  saveBlob(await pdf(<ParentReportPDF reports={reports} />).toBlob(), `${fileName}.pdf`);
}

// 학부모 리포트(주간·월간) 내려받기: 학생 한 명(studentId) 또는 반 전체(classId)
export default function ReportDownload({
  studentId,
  classId,
  fileLabel,
  compact = false,
}: {
  studentId?: string;
  classId?: string;
  fileLabel: string; // 파일 이름 앞부분(학생 이름·반 이름)
  compact?: boolean;
}) {
  const [kind, setKind] = useState<PeriodKind>("week");
  const [period, setPeriod] = useState<Period>(() => periodOptions("week").initial);
  const [busy, setBusy] = useState<"pdf" | "csv" | null>(null);
  const [msg, setMsg] = useState("");
  const { options } = periodOptions(kind);

  function changeKind(k: PeriodKind) {
    setKind(k);
    setPeriod(periodOptions(k).initial);
  }

  async function run(what: "pdf" | "csv") {
    setBusy(what);
    setMsg("");
    try {
      const reports = await fetchReports(period, { studentId, classId });
      const name = `${fileLabel}_${period.key}_${PERIOD_WORD[period.kind].file}`;
      if (what === "csv") saveBlob(new Blob([reportsToCsv(reports)], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
      else await downloadReportPdf(reports, name);
      setMsg(reports.length > 1 ? `${reports.length}명 리포트를 받았어요.` : "");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "리포트를 만들지 못했어요.");
    } finally {
      setBusy(null);
    }
  }

  const sz = compact ? "px-2.5 py-1 text-xs" : "px-3 py-2 text-sm";
  const btn = `${sz} rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50`;
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <div className="flex rounded-lg border border-gray-300 overflow-hidden">
        {(["week", "month"] as const).map((k) => (
          <button key={k} onClick={() => changeKind(k)} className={`${sz} ${kind === k ? "bg-emerald-700 text-white" : "bg-white text-gray-700"}`}>
            {k === "week" ? "주간" : "월간"}
          </button>
        ))}
      </div>
      <select
        value={period.key}
        onChange={(e) => setPeriod({ kind, key: e.target.value })}
        className={`border border-gray-300 rounded-lg ${compact ? "px-2 py-1 text-xs" : "px-2 py-2 text-sm"}`}
        aria-label="리포트 기간"
      >
        {options.map((p, i) => (
          <option key={p.key} value={p.key}>
            {periodLabel(p)}
            {i === 0 ? (kind === "week" ? " (이번 주)" : " (이번 달)") : i === 1 && kind === "week" ? " (지난주)" : ""}
          </option>
        ))}
      </select>
      <button onClick={() => run("pdf")} disabled={!!busy} className={btn}>
        {busy === "pdf" ? "만드는 중..." : "📄 리포트 PDF"}
      </button>
      <button onClick={() => run("csv")} disabled={!!busy} className={btn}>
        {busy === "csv" ? "만드는 중..." : "CSV"}
      </button>
      {msg && <span className="text-xs text-gray-500">{msg}</span>}
    </div>
  );
}
