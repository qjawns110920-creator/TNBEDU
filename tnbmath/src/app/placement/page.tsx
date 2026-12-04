"use client";

// 입학테스트(선생님): 응시 시작(태블릿·PC 또는 종이) + 응시 목록
import { useEffect, useState } from "react";
import Link from "next/link";
import { CONSENT_TEXT } from "@/lib/placement-consent";

interface TestRow {
  id: string;
  mode: string;
  status: string;
  accessCode: string | null;
  codeExpiresAt: string | null;
  name: string | null;
  grade: string | null;
  school: string | null;
  score: number;
  totalPoints: number;
  correctCount: number;
  itemCount: number;
  createdAt: string;
  submittedAt: string | null;
  studentId: string | null;
  piiDeletedAt: string | null;
  worksheet: { id: string; title: string };
  _count: { answers: number }; // 선생님 확인이 필요한 답 수
}
interface WsRow {
  id: string;
  title: string;
  grade: string | null;
  _count: { items: number };
}

const GRADES = ["초5", "초6", "중1", "중2", "중3", "고1", "고2", "고3"];
const STATUS_LABEL: Record<string, string> = { waiting: "응시 전", in_progress: "푸는 중", submitted: "제출함" };

function takeUrl(code: string) {
  return `${typeof window !== "undefined" ? window.location.origin : ""}/p/${code}`;
}

export default function PlacementPage() {
  const [tests, setTests] = useState<TestRow[]>([]);
  const [worksheets, setWorksheets] = useState<WsRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [wsId, setWsId] = useState("");
  const [mode, setMode] = useState<"app" | "paper">("app");
  const [paper, setPaper] = useState({ name: "", grade: "", school: "", parentPhone: "", consent: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [justStarted, setJustStarted] = useState<TestRow | null>(null);

  async function load() {
    const d = await (await fetch("/api/placements")).json().catch(() => ({}));
    setTests(d.tests ?? []);
    setWorksheets(d.worksheets ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/placements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ worksheetId: wsId, mode, ...(mode === "paper" ? paper : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "시작하지 못했어요");
      if (mode === "app") setJustStarted(d.test);
      else {
        // 종이 응시는 바로 답 입력 화면으로
        window.location.href = `/placement/${d.test.id}`;
        return;
      }
      setPaper({ name: "", grade: "", school: "", parentPhone: "", consent: false });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "시작하지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  async function reissue(t: TestRow) {
    const r = await fetch(`/api/placements/${t.id}/code`, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return alert(d.error || "코드를 만들지 못했어요");
    setJustStarted({ ...t, accessCode: d.test.accessCode, codeExpiresAt: d.test.codeExpiresAt });
    await load();
  }

  async function remove(t: TestRow) {
    if (!confirm(`${t.name ?? "이름 없는"} 응시 기록을 지울까요? 되돌릴 수 없어요.`)) return;
    const r = await fetch(`/api/placements/${t.id}`, { method: "DELETE" });
    if (!r.ok) return alert((await r.json().catch(() => ({}))).error || "지우지 못했어요");
    await load();
  }

  const expired = (t: TestRow) => !t.codeExpiresAt || new Date(t.codeExpiresAt).getTime() < Date.now();

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">입학테스트</h2>
        <p className="text-sm text-gray-500 mt-1">
          상담 온 학생이 계정 없이 시험을 봅니다. 학원 태블릿·PC로 보거나, 종이로 보고 답만 입력하면 바로 결과지가 나와요.
        </p>
      </div>

      {/* 응시 시작 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 space-y-4">
        <h3 className="font-semibold text-gray-800">응시 시작</h3>
        {worksheets.length === 0 && !loading ? (
          <p className="text-sm text-gray-500">
            입학테스트용 학습지가 없어요. <Link href="/worksheets" className="text-emerald-700 underline">학습지</Link> 목록에서 쓸 학습지의{" "}
            <b>입학테스트용으로</b>를 눌러 주세요.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-3 items-center">
              <select value={wsId} onChange={(e) => setWsId(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm min-w-[240px]">
                <option value="">입학테스트 학습지 고르기</option>
                {worksheets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title} ({w.grade ?? "학년 없음"} · {w._count.items}문항)
                  </option>
                ))}
              </select>
              <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm">
                {(["app", "paper"] as const).map((m) => (
                  <button key={m} onClick={() => setMode(m)} className={`px-3 py-2 ${mode === m ? "bg-emerald-700 text-white" : "bg-white text-gray-700"}`}>
                    {m === "app" ? "태블릿·PC로" : "종이로"}
                  </button>
                ))}
              </div>
            </div>
            {mode === "paper" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <input value={paper.name} onChange={(e) => setPaper({ ...paper, name: e.target.value })} placeholder="이름" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                  <select value={paper.grade} onChange={(e) => setPaper({ ...paper, grade: e.target.value })} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
                    <option value="">학년</option>
                    {GRADES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                  <input value={paper.school} onChange={(e) => setPaper({ ...paper, school: e.target.value })} placeholder="학교(선택)" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                  <input value={paper.parentPhone} onChange={(e) => setPaper({ ...paper, parentPhone: e.target.value })} placeholder="학부모 연락처" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                </div>
                <p className="text-xs text-gray-500 leading-relaxed bg-gray-50 rounded p-2">{CONSENT_TEXT}</p>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={paper.consent} onChange={(e) => setPaper({ ...paper, consent: e.target.checked })} />
                  학생·보호자에게 위 내용을 안내하고 동의를 받았습니다
                </label>
              </div>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              onClick={start}
              disabled={busy || !wsId}
              className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium hover:bg-emerald-800 disabled:opacity-50"
            >
              {busy ? "시작 중..." : mode === "app" ? "응시 코드 만들기" : "종이 응시 시작(답 입력하러 가기)"}
            </button>
          </>
        )}

        {justStarted?.accessCode && (
          <div className="rounded-xl border-2 border-emerald-600 bg-emerald-50 p-4 space-y-2">
            <p className="text-sm text-emerald-900">학원 태블릿·PC의 인터넷 창에서 아래 주소를 열어 학생에게 건네주세요. 3시간 동안, 한 번만 쓸 수 있어요.</p>
            <p className="text-2xl md:text-3xl font-mono font-bold text-emerald-900 break-all">{takeUrl(justStarted.accessCode)}</p>
            <div className="flex gap-3 text-sm">
              <button onClick={() => navigator.clipboard?.writeText(takeUrl(justStarted.accessCode!))} className="px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-800 bg-white">
                주소 복사
              </button>
              <a href={`/p/${justStarted.accessCode}`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white">
                이 기기에서 열기
              </a>
              <button onClick={() => setJustStarted(null)} className="ml-auto text-gray-500">닫기</button>
            </div>
            <p className="text-xs text-emerald-800">
              선생님 컴퓨터에서 &quot;이 기기에서 열기&quot;를 누르면 로그인된 창이라 다른 메뉴로 갈 수 있어요. 학생용 기기에서 여는 것을 권해요.
            </p>
          </div>
        )}
      </div>

      {/* 목록 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-4 border-b border-gray-100 font-semibold text-gray-800">응시 기록 {loading ? "" : `(${tests.length})`}</div>
        {loading ? (
          <div className="p-8 text-center text-gray-400">불러오는 중...</div>
        ) : tests.length === 0 ? (
          <div className="p-8 text-center text-gray-400">아직 응시 기록이 없어요.</div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {tests.map((t) => (
              <li key={t.id} className="p-4 flex flex-wrap items-center gap-3">
                <div className="min-w-0 mr-auto">
                  <p className="font-medium text-gray-800">
                    {t.piiDeletedAt ? <span className="text-gray-400">(보관 기간이 지나 이름을 지움)</span> : t.name ?? <span className="text-gray-400">이름 적기 전</span>}
                    {t.grade && <span className="ml-2 text-xs text-gray-500">{t.grade}</span>}
                    {t.school && <span className="ml-1 text-xs text-gray-500">{t.school}</span>}
                    {t.studentId && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">학생 등록함</span>}
                  </p>
                  <p className="text-xs text-gray-400">
                    {t.worksheet.title} · {t.mode === "app" ? "태블릿·PC" : "종이"} · {new Date(t.createdAt).toLocaleDateString("ko-KR")} ·{" "}
                    {STATUS_LABEL[t.status] ?? t.status}
                    {t.status !== "submitted" && t.mode === "app" && (expired(t) ? " · 코드 만료" : ` · 코드 ${t.accessCode}`)}
                  </p>
                </div>
                {t.status === "submitted" && (
                  <span className="text-sm font-semibold text-gray-800">
                    {t.score}/{t.totalPoints}점
                    {t._count.answers > 0 && <span className="ml-1 text-xs text-amber-700">· 확인 {t._count.answers}개</span>}
                  </span>
                )}
                {t.status !== "submitted" && t.mode === "app" && (
                  <button onClick={() => reissue(t)} className="text-xs text-indigo-600 hover:text-indigo-800">
                    코드 다시 만들기
                  </button>
                )}
                <Link href={`/placement/${t.id}`} className="text-sm px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-gray-50">
                  {t.status === "submitted" ? "결과 보기" : t.mode === "paper" ? "답 입력" : "보기"}
                </Link>
                {!t.studentId && (
                  <button onClick={() => remove(t)} className="text-xs text-red-400 hover:text-red-600">
                    삭제
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
