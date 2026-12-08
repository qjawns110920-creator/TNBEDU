"use client";

// 입학테스트 한 건: 종이 답 입력 · 결과(단원·유형·난이도별) · 선생님 확인 · 상담 메모 · 결과지 인쇄
// 인쇄하면 조작 칸은 숨고 "상담용 결과지" 한 장만 나온다.
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { difficultyLabelOf } from "@/lib/difficulty";
import MathText from "@/components/MathText";
import { answerView } from "@/lib/math-answer-view";
import { answerDisplay } from "@/lib/math-preview";

interface Item {
  id: string;
  number: number;
  answer: string;
  points: number;
  choicesCount: number | null;
  unit: string | null;
  type: string | null;
  difficulty: string | null;
  selected: string | null;
  isCorrect: boolean;
  earned: number;
  needsReview: boolean;
  timeSpentMs: number | null;
}
interface Group {
  key: string;
  correct: number;
  total: number;
  rate: number;
  numbers: number[];
}
interface Analysis {
  score: number;
  maxScore: number;
  scoreRate: number;
  correct: number;
  total: number;
  reviewing: number;
  totalTimeMs: number | null;
  byUnit: Group[];
  byType: Group[];
  byDifficulty: Group[];
  weakUnits: string[];
}
interface Test {
  id: string;
  mode: string;
  status: string;
  accessCode: string | null;
  codeExpiresAt: string | null;
  name: string | null;
  grade: string | null;
  school: string | null;
  parentPhone: string | null;
  consentAt: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  memo: string | null;
  piiDeletedAt: string | null;
  registeredAt: string | null;
  student: { id: string; name: string; username: string } | null;
  worksheet: { id: string; title: string; grade: string | null };
}

// 학생으로 등록(새 계정 만들기 또는 이미 가입한 학생과 연결)
function RegisterPanel({ testId, name, onDone }: { testId: string; name: string; onDone: () => void }) {
  const [mode, setMode] = useState<"new" | "link">("new");
  const [username, setUsername] = useState("");
  const [classId, setClassId] = useState("");
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [students, setStudents] = useState<{ id: string; name: string; grade: string; username: string }[]>([]);
  const [studentId, setStudentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ username: string; tempPassword: string } | null>(null);

  useEffect(() => {
    fetch("/api/classes?termId=current")
      .then((r) => r.json())
      .then((d) => setClasses((d.classes ?? []).map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }))))
      .catch(() => {});
    fetch("/api/students")
      .then((r) => r.json())
      .then((d) => setStudents(d.students ?? []))
      .catch(() => {});
  }, []);

  async function submit() {
    setBusy(true);
    try {
      const r = await fetch(`/api/placements/${testId}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "new" ? { mode, username, classId: classId || undefined } : { mode, studentId }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return alert(d.error || "등록하지 못했어요");
      if (mode === "new") setCreated({ username: d.username, tempPassword: d.tempPassword });
      else onDone();
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <div className="rounded-lg border-2 border-emerald-600 bg-emerald-50 p-4 space-y-2 text-sm">
        <p className="font-medium text-emerald-900">{name} 학생 계정을 만들었어요. 아래를 학생에게 알려 주세요(이 화면을 닫으면 비밀번호는 다시 볼 수 없어요).</p>
        <p className="text-lg">아이디 <b className="font-mono">{created.username}</b> · 임시 비밀번호 <b className="font-mono">{created.tempPassword}</b></p>
        <button onClick={onDone} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white">확인했어요</button>
      </div>
    );
  }

  // 같은 이름 학생을 위로
  const sorted = [...students].sort((a, b) => Number(b.name === name) - Number(a.name === name));
  return (
    <div className="space-y-3 text-sm">
      <div className="flex rounded-lg border border-gray-300 overflow-hidden w-fit">
        {(["new", "link"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={`px-3 py-1.5 ${mode === m ? "bg-emerald-700 text-white" : "bg-white text-gray-700"}`}>
            {m === "new" ? "새 학생 계정 만들기" : "이미 가입한 학생과 연결"}
          </button>
        ))}
      </div>
      {mode === "new" ? (
        <div className="flex flex-wrap gap-2 items-center">
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="학생 아이디(영문·숫자)" className="border border-gray-300 rounded-lg px-3 py-2" />
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2">
            <option value="">반은 나중에</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <span className="text-xs text-gray-500">이름·학년·학부모 연락처는 응시 기록에서 가져와요.</span>
        </div>
      ) : (
        <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 min-w-[260px]">
          <option value="">학생 고르기</option>
          {sorted.map((st) => (
            <option key={st.id} value={st.id}>{st.name} ({st.grade} · {st.username})</option>
          ))}
        </select>
      )}
      <button
        onClick={submit}
        disabled={busy || (mode === "new" ? !username.trim() : !studentId)}
        className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-medium disabled:opacity-50"
      >
        {busy ? "등록 중..." : "학생으로 등록"}
      </button>
    </div>
  );
}

const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨"];
const ACADEMY_KEY = "worksheet-print-academy"; // 학습지 인쇄에서 고친 학원 이름을 같이 쓴다

function fmtTime(ms: number | null) {
  if (ms == null) return "";
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`;
}

function Bar({ g }: { g: Group }) {
  const color = g.rate >= 80 ? "bg-emerald-600" : g.rate >= 60 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2 text-sm break-inside-avoid">
      <span className="w-40 shrink-0 truncate text-gray-700" title={g.key}>{g.key}</span>
      <span className="flex-1 h-3 rounded bg-gray-100 overflow-hidden print:border print:border-gray-300">
        <span className={`block h-full ${color}`} style={{ width: `${g.rate}%`, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }} />
      </span>
      <span className="w-24 shrink-0 text-right tabular-nums text-gray-700">
        {g.rate}% <span className="text-xs text-gray-400">({g.correct}/{g.total})</span>
      </span>
    </div>
  );
}

export default function PlacementDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [test, setTest] = useState<Test | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [inputs, setInputs] = useState<string[]>([]);
  const [quick, setQuick] = useState("");
  const [saving, setSaving] = useState(false);
  const [memo, setMemo] = useState("");
  const [memoSaved, setMemoSaved] = useState(true);
  const [editAnswers, setEditAnswers] = useState(false);
  const [academy, setAcademy] = useState("T&BEDU 수학");

  const load = useCallback(async () => {
    const r = await fetch(`/api/placements/${id}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setError(d.error || "불러오지 못했어요");
    setTest(d.test);
    setItems(d.items);
    setAnalysis(d.analysis);
    setInputs(d.items.map((it: Item) => it.selected ?? ""));
    setMemo(d.test.memo ?? "");
    setMemoSaved(true);
  }, [id]);

  useEffect(() => {
    load();
    try {
      const a = localStorage.getItem(ACADEMY_KEY);
      if (a) setAcademy(a);
    } catch {
      /* 무시 */
    }
  }, [load]);

  // 태블릿 응시 중이면 30초마다 새로 읽어 제출되면 바로 결과가 보이게
  useEffect(() => {
    if (!test || test.status === "submitted" || test.mode !== "app") return;
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [test, load]);

  // 객관식 한 줄 입력("35241 1432")을 객관식 칸에 차례로 채운다
  function applyQuick(line: string) {
    setQuick(line);
    const digits = [...line.replace(/\s+/g, "")];
    // k는 업데이트 함수 안에서 세야 한다(개발 모드에서 React가 이 함수를 두 번 부른다)
    setInputs((prev) => {
      let k = 0;
      return items.map((it, i) => {
        if (it.choicesCount == null) return prev[i] ?? "";
        const ch = digits[k++];
        if (ch === undefined) return prev[i] ?? "";
        const n = Number(ch);
        return Number.isInteger(n) && n >= 1 && n <= 9 ? CIRCLED[n - 1] : "";
      });
    });
  }

  async function saveAnswers() {
    setSaving(true);
    try {
      const r = await fetch(`/api/placements/${id}/paper`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selected: inputs }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return alert(d.error || "저장하지 못했어요");
      setEditAnswers(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function review(itemId: string, v: "correct" | "wrong") {
    const r = await fetch(`/api/placements/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviews: { [itemId]: v } }),
    });
    if (!r.ok) return alert((await r.json().catch(() => ({}))).error || "저장하지 못했어요");
    await load();
  }

  async function saveMemo() {
    const r = await fetch(`/api/placements/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memo }),
    });
    if (r.ok) setMemoSaved(true);
    else alert((await r.json().catch(() => ({}))).error || "저장하지 못했어요");
  }

  if (error) return <div className="max-w-4xl mx-auto p-8 text-center text-red-600">{error}</div>;
  if (!test) return <div className="max-w-4xl mx-auto p-8 text-center text-gray-400">불러오는 중...</div>;

  const submitted = test.status === "submitted";
  const showInput = (test.mode === "paper" && !submitted) || editAnswers;
  const displayName = test.piiDeletedAt ? "(보관 기간이 지나 이름을 지움)" : test.name ?? "(이름 적기 전)";
  const reviewItems = items.filter((it) => it.needsReview);

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          body, main { background: white !important; padding: 0 !important; }
          .sheet { box-shadow: none !important; border: none !important; padding: 0 !important; }
        }
      `}</style>

      {/* 조작 바 */}
      <div className="print:hidden flex flex-wrap items-center gap-3">
        <Link href="/placement" className="text-sm text-gray-500 hover:text-gray-800">← 입학테스트 목록</Link>
        <div className="ml-auto flex items-center gap-2">
          {submitted && (
            <>
              <label className="text-xs text-gray-500">
                학원 이름{" "}
                <input
                  value={academy}
                  onChange={(e) => {
                    setAcademy(e.target.value);
                    try {
                      localStorage.setItem(ACADEMY_KEY, e.target.value);
                    } catch {
                      /* 무시 */
                    }
                  }}
                  className="border border-gray-300 rounded px-2 py-1 text-xs w-36"
                />
              </label>
              <button onClick={() => window.print()} className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium hover:bg-emerald-800">
                결과지 인쇄 / PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* 응시 중 안내 */}
      {!submitted && test.mode === "app" && (
        <div className="print:hidden rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900 space-y-1">
          <p>
            {test.consentAt ? `${displayName} 학생이 푸는 중이에요.` : "학생이 아직 이름을 적지 않았어요."} 제출하면 이 화면에 결과가 나와요(30초마다 새로 고침).
          </p>
          {test.accessCode && (
            <p>
              응시 주소: <span className="font-mono font-bold">/p/{test.accessCode}</span>
              {test.codeExpiresAt && ` · ${new Date(test.codeExpiresAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}까지`}
            </p>
          )}
        </div>
      )}

      {/* 선생님 확인이 필요한 주관식 */}
      {reviewItems.length > 0 && (
        <div className="print:hidden rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
          <p className="text-sm font-medium text-amber-900">표기가 특이해 자동으로 판단하지 못한 답이에요. 맞음/틀림을 정해 주세요.</p>
          {reviewItems.map((it) => (
            <div key={it.id} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="w-12 font-medium">{it.number}번</span>
              <span>학생 답: <b><MathText text={answerDisplay(it.selected ?? "")} /></b></span>
              <span className="text-gray-600">정답: <MathText text={answerView(it.answer)} /></span>
              <button onClick={() => review(it.id, "correct")} className="px-2 py-1 rounded border border-emerald-600 text-emerald-700 bg-white">맞음</button>
              <button onClick={() => review(it.id, "wrong")} className="px-2 py-1 rounded border border-red-400 text-red-600 bg-white">틀림</button>
            </div>
          ))}
        </div>
      )}

      {/* 답 입력(종이 응시, 또는 고쳐 넣기) */}
      {showInput && (
        <div className="print:hidden bg-white rounded-xl shadow-sm border border-gray-100 p-5 space-y-4">
          <h3 className="font-semibold text-gray-800">{test.mode === "paper" ? "종이 답 입력" : "답 고쳐 넣기"}</h3>
          {items.some((it) => it.choicesCount != null) && (
            <label className="block text-sm text-gray-600 space-y-1">
              <span>객관식 답을 숫자 한 줄로 (예: 35241 14321, 안 고른 문제는 0)</span>
              <input value={quick} onChange={(e) => applyQuick(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono text-base" />
            </label>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2">
            {items.map((it, i) => (
              <label key={it.id} className="text-xs text-gray-500 space-y-0.5">
                <span>{it.number}번 {it.choicesCount != null ? "(객관식)" : "(주관식)"}</span>
                <input
                  value={inputs[i] ?? ""}
                  onChange={(e) => setInputs((p) => p.map((v, k) => (k === i ? e.target.value : v)))}
                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm text-gray-900"
                />
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <button onClick={saveAnswers} disabled={saving} className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium disabled:opacity-50">
              {saving ? "채점 중..." : "채점하고 저장"}
            </button>
            {editAnswers && (
              <button onClick={() => setEditAnswers(false)} className="px-3 py-2 text-sm text-gray-500">취소</button>
            )}
          </div>
        </div>
      )}

      {/* 결과지(화면·인쇄 공용) */}
      <div className="sheet bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-5">
        <div className="flex items-end justify-between border-b-2 border-gray-800 pb-2">
          <div>
            <p className="text-xs text-gray-500">{academy}</p>
            <h1 className="text-xl font-bold text-gray-900">입학테스트 결과</h1>
          </div>
          <p className="text-xs text-gray-500 text-right">
            {test.worksheet.title}
            <br />
            {test.submittedAt ? new Date(test.submittedAt).toLocaleDateString("ko-KR") : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-700">
          <span>이름 <b className="text-gray-900">{displayName}</b></span>
          {test.grade && <span>학년 <b className="text-gray-900">{test.grade}</b></span>}
          {test.school && <span>학교 <b className="text-gray-900">{test.school}</b></span>}
          <span className="print:hidden">연락처 {test.piiDeletedAt ? "-" : test.parentPhone ?? "-"}</span>
          <span className="print:hidden">{test.mode === "app" ? "태블릿·PC 응시" : "종이 응시"}</span>
        </div>

        {!submitted || !analysis ? (
          <p className="text-gray-400 text-sm">아직 결과가 없어요.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs text-gray-500">점수</p>
                <p className="text-2xl font-bold text-gray-900">
                  {analysis.score}<span className="text-sm text-gray-500">/{analysis.maxScore}</span>
                </p>
              </div>
              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs text-gray-500">맞힌 문제</p>
                <p className="text-2xl font-bold text-gray-900">
                  {analysis.correct}<span className="text-sm text-gray-500">/{analysis.total}</span>
                </p>
              </div>
              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs text-gray-500">걸린 시간</p>
                <p className="text-2xl font-bold text-gray-900">{analysis.totalTimeMs != null ? fmtTime(analysis.totalTimeMs) : "-"}</p>
              </div>
            </div>
            {analysis.reviewing > 0 && (
              <p className="text-xs text-amber-700">선생님 확인 중인 답 {analysis.reviewing}개는 아직 0점으로 계산돼 있어요.</p>
            )}

            <section className="space-y-2 break-inside-avoid">
              <h2 className="font-semibold text-gray-800">단원별 정답률</h2>
              {analysis.byUnit.map((g) => <Bar key={g.key} g={g} />)}
            </section>

            <section className="space-y-2 break-inside-avoid">
              <h2 className="font-semibold text-gray-800">난이도별 정답률</h2>
              {analysis.byDifficulty.map((g) => <Bar key={g.key} g={g} />)}
            </section>

            {analysis.byType.length > 0 && (
              <section className="space-y-2 break-inside-avoid">
                <h2 className="font-semibold text-gray-800">유형별 정답률 <span className="text-xs font-normal text-gray-400">(낮은 순)</span></h2>
                {analysis.byType.slice(0, 8).map((g) => <Bar key={g.key} g={g} />)}
              </section>
            )}

            {analysis.weakUnits.length > 0 && (
              <p className="text-sm text-gray-800 bg-red-50 rounded-lg px-3 py-2 break-inside-avoid">
                <b>보완이 필요한 단원:</b> {analysis.weakUnits.join(", ")}
              </p>
            )}

            <section className="break-inside-avoid">
              <h2 className="font-semibold text-gray-800 mb-2">문항별 결과</h2>
              <div className="grid grid-cols-10 gap-1 text-center text-xs">
                {items.map((it) => (
                  <div
                    key={it.id}
                    className={`rounded border py-1 ${it.needsReview ? "border-amber-300 bg-amber-50" : it.isCorrect ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}
                    style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
                  >
                    <div className="text-gray-500">{it.number}</div>
                    <div className="font-bold">{it.needsReview ? "?" : it.isCorrect ? "O" : "X"}</div>
                  </div>
                ))}
              </div>
            </section>

            {(memo || !memoSaved) && (
              <section className="hidden print:block break-inside-avoid">
                <h2 className="font-semibold text-gray-800 mb-1">선생님 의견</h2>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{memo}</p>
              </section>
            )}
          </>
        )}
      </div>

      {/* 문항 자세히(선생님용, 인쇄 안 함) */}
      {submitted && (
        <div className="print:hidden bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto">
          <div className="p-4 flex items-center border-b border-gray-100">
            <h3 className="font-semibold text-gray-800">문항 자세히</h3>
            {!editAnswers && (
              <button onClick={() => setEditAnswers(true)} className="ml-auto text-xs text-gray-500 hover:text-gray-800">답 고쳐 넣기</button>
            )}
          </div>
          <table className="w-full text-sm">
            <thead className="text-xs text-gray-500 bg-gray-50">
              <tr>
                <th className="p-2 text-left">번호</th>
                <th className="p-2 text-left">단원·유형</th>
                <th className="p-2">난이도</th>
                <th className="p-2">학생 답</th>
                <th className="p-2">정답</th>
                <th className="p-2">결과</th>
                <th className="p-2">시간</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="p-2">{it.number}</td>
                  <td className="p-2 text-xs text-gray-600">{[it.unit, it.type].filter(Boolean).join(" · ") || "-"}</td>
                  <td className="p-2 text-center">{difficultyLabelOf(it.difficulty) || "-"}</td>
                  <td className="p-2 text-center">{it.selected ? <MathText text={answerDisplay(it.selected)} /> : <span className="text-gray-300">비움</span>}</td>
                  <td className="p-2 text-center"><MathText text={answerView(it.answer)} /></td>
                  <td className={`p-2 text-center font-bold ${it.needsReview ? "text-amber-600" : it.isCorrect ? "text-emerald-600" : "text-red-500"}`}>
                    {it.needsReview ? "확인" : it.isCorrect ? "O" : "X"}
                  </td>
                  <td className="p-2 text-center text-xs text-gray-500">{fmtTime(it.timeSpentMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 학생으로 등록 */}
      {submitted && !test.piiDeletedAt && (
        <div className="print:hidden bg-white rounded-xl shadow-sm border border-gray-100 p-5 space-y-3">
          <h3 className="font-semibold text-gray-800">학생으로 등록</h3>
          {test.student ? (
            <p className="text-sm text-gray-700">
              등록함: <Link href={`/students/${test.student.id}`} className="text-emerald-700 underline">{test.student.name}</Link> (아이디 {test.student.username})
              {test.registeredAt && ` · ${new Date(test.registeredAt).toLocaleDateString("ko-KR")}`}
            </p>
          ) : (
            <RegisterPanel testId={test.id} name={test.name ?? ""} onDone={load} />
          )}
        </div>
      )}

      {/* 상담 메모 */}
      <div className="print:hidden bg-white rounded-xl shadow-sm border border-gray-100 p-5 space-y-2">
        <h3 className="font-semibold text-gray-800">상담 메모 <span className="text-xs font-normal text-gray-400">(결과지에 &quot;선생님 의견&quot;으로 인쇄돼요)</span></h3>
        <textarea
          value={memo}
          onChange={(e) => {
            setMemo(e.target.value);
            setMemoSaved(false);
          }}
          rows={3}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
          placeholder="예: 이차방정식 근의 공식은 알지만 판별식 활용이 약함. 중3 심화반 추천."
        />
        <button onClick={saveMemo} disabled={memoSaved} className="px-3 py-1.5 rounded-lg border border-gray-300 text-sm disabled:opacity-40">
          {memoSaved ? "저장됨" : "메모 저장"}
        </button>
      </div>
    </div>
  );
}
