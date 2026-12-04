"use client";

// 리포트(선생님): 반과 기간(주간·월간)을 고르면 학생마다 한 줄.
// 주의가 필요한 학생(미제출·정답률 급락·낮음)이 맨 위, 한마디를 그 자리에서 적고, 반 전체 PDF·학부모 링크를 바로 보낸다.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  attentionFlags,
  PERIOD_WORD,
  periodLabel,
  reportsToCsv,
  sortByAttention,
  type Period,
  type PeriodKind,
  type StudentReport,
} from "@/lib/report-format";
import { downloadReportPdf, fetchReports, periodOptions, saveBlob } from "@/components/reports/ReportDownload";

interface ClassRow {
  id: string;
  name: string;
}
interface Share {
  id: string;
  token: string;
  expiresAt: string;
  viewCount: number;
  lastViewedAt: string | null;
}

const shareUrl = (token: string) => `${typeof window !== "undefined" ? window.location.origin : ""}/r/${token}`;

function kakaoText(r: StudentReport, token: string, expiresAt: string) {
  const w = PERIOD_WORD[r.period.kind];
  return [
    `[T&BEDU 수학] ${r.student.name} 학생 ${w.title}(${periodLabel(r.period)})를 보내 드립니다.`,
    shareUrl(token),
    `(${new Date(expiresAt).toLocaleDateString("ko-KR")}까지 볼 수 있어요)`,
  ].join("\n");
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt("아래 글을 복사해 주세요", text);
    return false;
  }
}

export default function ReportsPage() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState("");
  const [kind, setKind] = useState<PeriodKind>("week");
  const [period, setPeriod] = useState<Period>(() => periodOptions("week").initial);
  const [reports, setReports] = useState<StudentReport[] | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({}); // 서버에 저장된 한마디(바뀐 것만 저장)
  const [shares, setShares] = useState<Record<string, Share>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    fetch("/api/classes?termId=current")
      .then((r) => r.json())
      .then((d) => {
        const list: ClassRow[] = d.classes ?? [];
        setClasses(list);
        if (list[0]) setClassId(list[0].id);
      });
  }, []);

  const load = useCallback(async () => {
    if (!classId) return;
    setLoading(true);
    setError("");
    setReports(null);
    try {
      const q = new URLSearchParams({ classId, kind: period.kind, key: period.key });
      const [list, cm] = await Promise.all([
        fetchReports(period, { classId }),
        fetch(`/api/teacher/report-comments?${q}`).then((r) => r.json()),
      ]);
      setReports(list);
      setComments(cm.comments ?? {});
      setSaved(cm.comments ?? {});
      const sq = new URLSearchParams({ kind: period.kind, key: period.key, studentIds: list.map((r) => r.student.id).join(",") });
      const sh = await fetch(`/api/teacher/report-shares?${sq}`).then((r) => r.json());
      setShares(sh.shares ?? {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했어요");
    } finally {
      setLoading(false);
    }
  }, [classId, period]);

  useEffect(() => {
    load();
  }, [load]);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  }

  const w = PERIOD_WORD[period.kind];
  const rows = useMemo(
    () => (reports ? sortByAttention(reports.map((report) => ({ report, flags: attentionFlags(report, w.prev) }))) : []),
    [reports, w.prev]
  );
  const attentionCount = rows.filter((r) => r.flags.length).length;
  const className = classes.find((c) => c.id === classId)?.name ?? "반";

  async function saveComment(studentId: string) {
    const body = (comments[studentId] ?? "").trim();
    if (body === (saved[studentId] ?? "")) return;
    const r = await fetch("/api/teacher/report-comments", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, kind: period.kind, key: period.key, body }),
    });
    if (!r.ok) return alert((await r.json().catch(() => ({}))).error || "한마디를 저장하지 못했어요");
    setSaved((s) => ({ ...s, [studentId]: body }));
    // PDF·링크에 바로 반영되게 리포트의 한마디도 바꿔 둔다
    setReports((list) => list?.map((x) => (x.student.id === studentId ? { ...x, comments: body ? [body] : [] } : x)) ?? null);
    flash("한마디를 저장했어요");
  }

  // 저장 안 한 한마디가 있으면 먼저 저장한다(PDF·링크에 빠지지 않게)
  async function flushComments() {
    for (const id of Object.keys(comments)) await saveComment(id);
  }

  async function allPdf() {
    if (!reports?.length) return;
    setBusy("pdf");
    try {
      await flushComments();
      const fresh = await fetchReports(period, { classId });
      await downloadReportPdf(fresh, `${className}_${period.key}_${w.file}`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "PDF를 만들지 못했어요");
    } finally {
      setBusy("");
    }
  }

  async function onePdf(r: StudentReport) {
    setBusy(`pdf-${r.student.id}`);
    try {
      await saveComment(r.student.id);
      const [fresh] = await fetchReports(period, { studentId: r.student.id });
      await downloadReportPdf([fresh], `${r.student.name}_${period.key}_${w.file}`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "PDF를 만들지 못했어요");
    } finally {
      setBusy("");
    }
  }

  async function ensureShare(studentId: string): Promise<Share | null> {
    if (shares[studentId]) return shares[studentId];
    const r = await fetch("/api/teacher/report-shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentIds: [studentId], kind: period.kind, key: period.key }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      alert(d.error || "링크를 만들지 못했어요");
      return null;
    }
    setShares((s) => ({ ...s, ...d.shares }));
    return d.shares?.[studentId] ?? null;
  }

  async function copyLink(r: StudentReport, withText: boolean) {
    setBusy(`link-${r.student.id}`);
    try {
      await saveComment(r.student.id);
      const s = await ensureShare(r.student.id);
      if (!s) return;
      const ok = await copy(withText ? kakaoText(r, s.token, s.expiresAt) : shareUrl(s.token));
      if (ok) flash(withText ? "카톡에 붙여 넣을 글을 복사했어요" : "링크를 복사했어요");
    } finally {
      setBusy("");
    }
  }

  async function revoke(r: StudentReport) {
    const s = shares[r.student.id];
    if (!s || !confirm(`${r.student.name} 학생 리포트 링크를 끌까요? 이미 보낸 주소로는 더 이상 열리지 않아요.`)) return;
    const res = await fetch(`/api/teacher/report-shares/${s.id}`, { method: "DELETE" });
    if (!res.ok) return alert((await res.json().catch(() => ({}))).error || "끄지 못했어요");
    setShares((x) => {
      const n = { ...x };
      delete n[r.student.id];
      return n;
    });
    flash("링크를 껐어요");
  }

  const { options } = periodOptions(kind);
  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">리포트</h2>
        <p className="text-sm text-gray-500 mt-1">
          반과 기간을 고르면 학생마다 결과가 나와요. 주의가 필요한 학생이 위에 있어요. 한마디를 적고 PDF나 링크로 학부모님께 보내세요.
        </p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 flex flex-wrap items-center gap-3">
        <select value={classId} onChange={(e) => setClassId(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm" aria-label="반">
          {classes.length === 0 && <option value="">반이 없어요</option>}
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm">
          {(["week", "month"] as const).map((k) => (
            <button
              key={k}
              onClick={() => {
                setKind(k);
                setPeriod(periodOptions(k).initial);
              }}
              className={`px-3 py-2 ${kind === k ? "bg-emerald-700 text-white" : "bg-white text-gray-700"}`}
            >
              {k === "week" ? "주간" : "월간"}
            </button>
          ))}
        </div>
        <select value={period.key} onChange={(e) => setPeriod({ kind, key: e.target.value })} className="border border-gray-300 rounded-lg px-3 py-2 text-sm" aria-label="기간">
          {options.map((p, i) => (
            <option key={p.key} value={p.key}>
              {periodLabel(p)}
              {i === 0 ? (kind === "week" ? " (이번 주)" : " (이번 달)") : i === 1 && kind === "week" ? " (지난주)" : ""}
            </option>
          ))}
        </select>
        <div className="ml-auto flex gap-2">
          <button onClick={allPdf} disabled={!reports?.length || !!busy} className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium disabled:opacity-50">
            {busy === "pdf" ? "만드는 중..." : "📄 반 전체 PDF"}
          </button>
          <button
            onClick={() => reports && saveBlob(new Blob([reportsToCsv(reports)], { type: "text/csv;charset=utf-8" }), `${className}_${period.key}_${w.file}.csv`)}
            disabled={!reports?.length}
            className="px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-700 disabled:opacity-50"
          >
            CSV
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <div className="p-10 text-center text-gray-400">리포트를 계산하는 중...</div>}

      {reports && (
        <>
          <p className="text-sm text-gray-600">
            {periodLabel(period)} · 학생 {reports.length}명
            {attentionCount > 0 ? <span className="text-amber-700"> · 주의가 필요한 학생 {attentionCount}명</span> : " · 주의가 필요한 학생 없음"}
          </p>
          <ul className="space-y-3">
            {rows.map(({ report: r, flags }) => {
              const id = r.student.id;
              const diff = r.accuracy.rate != null && r.accuracy.prevRate != null ? r.accuracy.rate - r.accuracy.prevRate : null;
              const share = shares[id];
              const dirty = (comments[id] ?? "").trim() !== (saved[id] ?? "");
              return (
                <li key={id} className={`bg-white rounded-xl shadow-sm border p-4 ${flags.length ? "border-amber-300" : "border-gray-100"}`}>
                  <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
                    <div className="min-w-[140px]">
                      <Link href={`/students/${id}`} className="font-semibold text-gray-900 hover:underline">
                        {r.student.name}
                      </Link>
                      <span className="ml-1 text-xs text-gray-500">{r.student.grade}</span>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {flags.map((f) => (
                          <span key={f} className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-sm">
                      <p className="text-xs text-gray-500">숙제</p>
                      <p className={r.assignments.submitted < r.assignments.assigned ? "text-red-600 font-medium" : "text-gray-800"}>
                        {r.assignments.assigned ? `${r.assignments.submitted}/${r.assignments.assigned}` : "-"}
                      </p>
                    </div>
                    <div className="text-sm">
                      <p className="text-xs text-gray-500">정답률</p>
                      <p className="text-gray-800">
                        {r.accuracy.rate == null ? "-" : `${r.accuracy.rate}%`}
                        {diff != null && (
                          <span className={`ml-1 text-xs ${diff < 0 ? "text-red-600" : "text-emerald-700"}`}>
                            {diff >= 0 ? "▲" : "▼"}
                            {Math.abs(diff)}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="text-sm flex-1 min-w-[180px]">
                      <p className="text-xs text-gray-500">보완할 단원 · 자주 틀린 유형</p>
                      <p className="text-gray-800">
                        {r.weak.length ? r.weak.slice(0, 2).map((u) => `${u.name} ${u.rate}%`).join(", ") : <span className="text-gray-400">없음</span>}
                        {r.frequentWrong[0] && <span className="text-gray-500"> · {r.frequentWrong[0].name}</span>}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col md:flex-row gap-2">
                    <textarea
                      value={comments[id] ?? ""}
                      onChange={(e) => setComments((c) => ({ ...c, [id]: e.target.value }))}
                      onBlur={() => saveComment(id)}
                      rows={2}
                      maxLength={1000}
                      placeholder={`${w.cur} 한마디 (학부모님께 보여요)`}
                      className={`flex-1 border rounded-lg px-3 py-2 text-sm ${dirty ? "border-amber-400" : "border-gray-300"}`}
                      aria-label={`${r.student.name} 한마디`}
                    />
                    <div className="flex md:flex-col gap-1.5 text-xs shrink-0">
                      <button onClick={() => onePdf(r)} disabled={!!busy} className="px-2.5 py-1.5 rounded-lg border border-gray-300 text-gray-700 disabled:opacity-50">
                        {busy === `pdf-${id}` ? "만드는 중..." : "PDF"}
                      </button>
                      <button onClick={() => copyLink(r, true)} disabled={!!busy} className="px-2.5 py-1.5 rounded-lg bg-yellow-300 text-gray-900 disabled:opacity-50">
                        카톡 글 복사
                      </button>
                      <button onClick={() => copyLink(r, false)} disabled={!!busy} className="px-2.5 py-1.5 rounded-lg border border-gray-300 text-gray-700 disabled:opacity-50">
                        링크만 복사
                      </button>
                      {share && (
                        <button onClick={() => revoke(r)} className="px-2.5 py-1.5 text-red-500 hover:text-red-700">
                          링크 끄기
                        </button>
                      )}
                    </div>
                  </div>
                  {share && (
                    <p className="mt-1 text-xs text-gray-400">
                      링크 {new Date(share.expiresAt).toLocaleDateString("ko-KR")}까지 · {share.viewCount ? `학부모님이 ${share.viewCount}번 열어 봄` : "아직 안 열어 봄"}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {toast && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-sm px-4 py-2 rounded-lg shadow-lg">{toast}</div>}
    </div>
  );
}
