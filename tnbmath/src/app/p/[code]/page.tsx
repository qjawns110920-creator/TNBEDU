"use client";

// 입학테스트 응시 화면(로그인 없이 1회용 코드로 열림, 학원 태블릿·PC용).
// 순서: 이름·학년·연락처 + 개인정보 동의 → 한 문제씩 풀기(문항별 머문 시간 기록) → 제출 확인 → 끝.
// 풀던 답은 이 기기에 잠시 저장해 새로 고쳐도 이어서 풀 수 있다. 점수는 응시자에게 보여 주지 않는다.
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import MathText from "@/components/MathText";
import { CONSENT_TEXT } from "@/lib/placement-consent";

interface Item {
  id: string;
  number: number;
  choicesCount: number | null;
  problemLatex: string | null;
  figure: string | null;
}
interface TestInfo {
  title: string;
  grade: string | null;
  started: boolean;
  name: string | null;
  items: Item[];
}
type Saved = { answers: Record<string, string>; times: Record<string, number>; index: number };

const GRADES = ["초5", "초6", "중1", "중2", "중3", "고1", "고2", "고3"];
const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨"];


function loadSaved(key: string): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    if (v && typeof v === "object") return { answers: v.answers ?? {}, times: v.times ?? {}, index: Number(v.index) || 0 };
  } catch {
    /* 저장 불가 환경 */
  }
  return { answers: {}, times: {}, index: 0 };
}

export default function PlacementTakePage() {
  const { code } = useParams<{ code: string }>();
  const storeKey = `placement-${code}`;
  const [info, setInfo] = useState<TestInfo | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"loading" | "profile" | "test" | "confirm" | "done">("loading");
  const [profile, setProfile] = useState({ name: "", grade: "", school: "", parentPhone: "", consent: false });
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const times = useRef<Record<string, number>>({});
  const enteredAt = useRef<number>(0);

  useEffect(() => {
    fetch(`/api/placement-take/${encodeURIComponent(code)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "응시 화면을 열지 못했어요");
        const s = loadSaved(storeKey);
        setInfo(d);
        setAnswers(s.answers);
        times.current = s.times;
        setIndex(Math.min(s.index, d.items.length - 1));
        setStep(d.started ? "test" : "profile");
      })
      .catch((e) => setError(e.message));
  }, [code, storeKey]);

  // 지금 문항에 머문 시간을 더해 둔다
  const flushTime = useCallback(() => {
    if (!info || step !== "test") return;
    const id = info.items[index]?.id;
    if (id && enteredAt.current) {
      times.current[id] = (times.current[id] ?? 0) + (Date.now() - enteredAt.current);
    }
    enteredAt.current = Date.now();
  }, [info, index, step]);

  useEffect(() => {
    if (step === "test") enteredAt.current = Date.now();
  }, [step, index]);

  useEffect(() => {
    if (!info) return;
    try {
      localStorage.setItem(storeKey, JSON.stringify({ answers, times: times.current, index }));
    } catch {
      /* 저장 불가 환경이면 이번 화면에서만 */
    }
  }, [answers, index, info, storeKey]);

  function go(next: number) {
    flushTime();
    setIndex(next);
  }

  async function start() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/placement-take/${encodeURIComponent(code)}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "시작하지 못했어요");
      setStep("test");
    } catch (e) {
      setError(e instanceof Error ? e.message : "시작하지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!info) return;
    setBusy(true);
    setError("");
    try {
      const payload: Record<string, { selected: string; timeSpentMs: number | null }> = {};
      for (const it of info.items) payload[it.id] = { selected: answers[it.id] ?? "", timeSpentMs: times.current[it.id] ?? null };
      const r = await fetch(`/api/placement-take/${encodeURIComponent(code)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: payload }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "제출하지 못했어요");
      try {
        localStorage.removeItem(storeKey);
      } catch {
        /* 무시 */
      }
      setStep("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "제출하지 못했어요. 다시 눌러 주세요");
    } finally {
      setBusy(false);
    }
  }

  const shell = (children: React.ReactNode) => (
    <div className="max-w-3xl mx-auto w-full">
      <p className="text-xs text-gray-400 mb-3">T&BEDU 입학테스트{info ? ` · ${info.title}` : ""}</p>
      {children}
    </div>
  );

  if (step === "loading") {
    return shell(<div className="p-10 text-center text-gray-500">{error || "불러오는 중..."}</div>);
  }
  if (!info) return shell(<div className="p-10 text-center text-red-600">{error}</div>);

  if (step === "done") {
    return shell(
      <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center space-y-3">
        <p className="text-2xl font-bold text-gray-900">제출했어요 👏</p>
        <p className="text-gray-600">수고했어요. 선생님께 다 풀었다고 알려 주세요.</p>
      </div>
    );
  }

  if (step === "profile") {
    const set = (k: keyof typeof profile, v: string | boolean) => setProfile((p) => ({ ...p, [k]: v }));
    return shell(
      <div className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
        <h1 className="text-xl font-bold text-gray-900">입학테스트를 시작해요</h1>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-sm text-gray-600 space-y-1">
            <span>이름</span>
            <input value={profile.name} onChange={(e) => set("name", e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base" />
          </label>
          <label className="text-sm text-gray-600 space-y-1">
            <span>학년</span>
            <select value={profile.grade} onChange={(e) => set("grade", e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base">
              <option value="">고르기</option>
              {GRADES.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-gray-600 space-y-1">
            <span>학교 (선택)</span>
            <input value={profile.school} onChange={(e) => set("school", e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base" />
          </label>
          <label className="text-sm text-gray-600 space-y-1">
            <span>학부모 연락처</span>
            <input
              value={profile.parentPhone}
              onChange={(e) => set("parentPhone", e.target.value)}
              inputMode="tel"
              placeholder="010-0000-0000"
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base"
            />
          </label>
        </div>
        <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 text-sm text-gray-600 leading-relaxed">{CONSENT_TEXT}</div>
        <label className="flex items-center gap-2 text-sm text-gray-800">
          <input type="checkbox" checked={profile.consent} onChange={(e) => set("consent", e.target.checked)} className="w-5 h-5" />
          위 내용을 읽었고 개인정보 수집·이용에 동의합니다
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          onClick={start}
          disabled={busy}
          className="w-full py-3 rounded-xl bg-emerald-700 text-white text-base font-semibold hover:bg-emerald-800 disabled:opacity-50"
        >
          {busy ? "준비 중..." : "시험 시작"}
        </button>
      </div>
    );
  }

  const items = info.items;
  const answeredCount = items.filter((it) => (answers[it.id] ?? "").trim()).length;

  if (step === "confirm") {
    const empty = items.filter((it) => !(answers[it.id] ?? "").trim()).map((it) => it.number);
    return shell(
      <div className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
        <h2 className="text-xl font-bold text-gray-900">제출할까요?</h2>
        <p className="text-gray-700">
          {items.length}문제 중 {answeredCount}문제를 풀었어요.
          {empty.length > 0 && <span className="text-red-600"> 비운 문제: {empty.join(", ")}번</span>}
        </p>
        <p className="text-sm text-gray-500">제출하면 다시 고칠 수 없어요.</p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button onClick={() => setStep("test")} className="flex-1 py-3 rounded-xl border border-gray-300 text-gray-700">
            다시 보기
          </button>
          <button onClick={submit} disabled={busy} className="flex-1 py-3 rounded-xl bg-emerald-700 text-white font-semibold disabled:opacity-50">
            {busy ? "제출 중..." : "제출하기"}
          </button>
        </div>
      </div>
    );
  }

  const it = items[index];
  const value = answers[it.id] ?? "";
  const setValue = (v: string) => setAnswers((a) => ({ ...a, [it.id]: v }));

  return shell(
    <div className="space-y-4">
      {/* 문항 번호판: 푼 문제는 색칠 */}
      <div className="flex flex-wrap gap-1.5">
        {items.map((x, i) => (
          <button
            key={x.id}
            onClick={() => go(i)}
            className={`w-9 h-9 rounded-lg text-sm border ${
              i === index
                ? "border-emerald-700 bg-emerald-700 text-white"
                : (answers[x.id] ?? "").trim()
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-gray-200 bg-white text-gray-500"
            }`}
          >
            {x.number}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-4">
        <div className="text-base text-gray-900 leading-relaxed">
          <span className="font-bold mr-1">{it.number}.</span>
          {it.problemLatex ? <MathText text={it.problemLatex} /> : <span className="text-gray-500">종이 시험지의 {it.number}번을 보고 답하세요.</span>}
        </div>
        {it.figure && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={it.figure} alt={`${it.number}번 그림`} className="max-w-full max-h-80 mx-auto" />
        )}

        {it.choicesCount != null ? (
          <div className="flex flex-wrap gap-2">
            {CIRCLED.slice(0, it.choicesCount).map((c) => (
              <button
                key={c}
                onClick={() => setValue(value === c ? "" : c)}
                className={`w-14 h-14 rounded-xl text-2xl border ${value === c ? "bg-emerald-700 text-white border-emerald-700" : "bg-white border-gray-300 text-gray-800"}`}
              >
                {c}
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="답을 적으세요 (예: 1/2, 2√3)"
              className="w-full border border-gray-300 rounded-lg px-3 py-3 text-lg"
            />
            <div className="flex flex-wrap gap-1.5">
              {["√", "π", "²", "/", "-", "≤", "≥", ","].map((s) => (
                <button key={s} onClick={() => setValue(value + s)} className="px-3 py-1.5 rounded-lg border border-gray-300 text-base bg-white">
                  {s}
                </button>
              ))}
            </div>
            {value && (
              <p className="text-sm text-gray-500">
                미리보기: <MathText text={`$${value.replace(/√(\d+|\([^)]*\))/g, "\\sqrt{$1}").replace(/π/g, "\\pi ")}$`} />
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex gap-3">
        <button
          onClick={() => go(Math.max(0, index - 1))}
          disabled={index === 0}
          className="flex-1 py-3 rounded-xl border border-gray-300 text-gray-700 disabled:opacity-40"
        >
          ← 이전
        </button>
        {index < items.length - 1 ? (
          <button onClick={() => go(index + 1)} className="flex-1 py-3 rounded-xl bg-emerald-700 text-white font-semibold">
            다음 →
          </button>
        ) : (
          <button
            onClick={() => {
              flushTime();
              setStep("confirm");
            }}
            className="flex-1 py-3 rounded-xl bg-emerald-700 text-white font-semibold"
          >
            다 풀었어요
          </button>
        )}
      </div>
      <p className="text-xs text-gray-400 text-center">
        {answeredCount}/{items.length} 풀었음
      </p>
    </div>
  );
}
