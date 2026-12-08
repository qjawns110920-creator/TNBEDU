"use client";

// 채점 확인: 규칙으로 판단하지 못한 주관식 답을 선생님이 맞음/틀림으로 정한다.
// 정하면 그 학생의 점수·오답노트가 바로 다시 계산된다.
import { useEffect, useState } from "react";
import Link from "next/link";
import MathText from "@/components/MathText";
import { answerView } from "@/lib/math-answer-view";
import { answerDisplay } from "@/lib/math-preview";

interface Item {
  answerId: string;
  student: string;
  className: string;
  assignment: string;
  number: number | null;
  correct: string;
  selected: string;
  maxPoints: number;
}

export default function ReviewPage() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/teacher/review")
      .then((r) => r.json())
      .then((d) => setItems(d.items ?? []))
      .catch(() => setError("목록을 불러오지 못했어요."));
  }, []);

  async function decide(it: Item, correct: boolean) {
    setBusy(it.answerId);
    setError("");
    try {
      const res = await fetch("/api/teacher/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answerId: it.answerId, correct }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "저장하지 못했어요.");
      setItems((list) => (list ?? []).filter((x) => x.answerId !== it.answerId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div>
        <Link href="/" className="text-sm text-gray-500 hover:text-gray-700">
          &larr; 대시보드
        </Link>
        <h2 className="text-2xl font-bold text-gray-900 mt-1">채점 확인</h2>
        <p className="text-sm text-gray-500 mt-1">
          표기가 특이해서 자동으로 판단하지 못한 주관식 답이에요. 맞음·틀림을 누르면 점수와 오답노트가 바로 반영돼요.
        </p>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {items === null ? (
        <p className="text-center text-gray-400 py-12">불러오는 중...</p>
      ) : items.length === 0 ? (
        <p className="text-center text-gray-500 py-12 bg-white rounded-xl border border-gray-100">확인할 답이 없어요.</p>
      ) : (
        <ul className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-100">
          {items.map((it) => (
            <li key={it.answerId} className="p-4 flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs text-gray-500">
                  {it.className} · {it.assignment} · {it.number ?? "?"}번 · {it.student} · {it.maxPoints}점
                </p>
                <p className="text-sm">
                  <span className="text-gray-500">학생 답 </span>
                  <b className="text-gray-900">
                    <MathText text={answerDisplay(it.selected)} />
                  </b>
                  <span className="text-gray-400 text-xs ml-1">({it.selected})</span>
                </p>
                <p className="text-sm">
                  <span className="text-gray-500">정답 </span>
                  <b className="text-emerald-700">
                    <MathText text={answerView(it.correct)} />
                  </b>
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  onClick={() => decide(it, true)}
                  disabled={busy === it.answerId}
                  className="px-4 py-2 text-sm rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  맞음
                </button>
                <button
                  onClick={() => decide(it, false)}
                  disabled={busy === it.answerId}
                  className="px-4 py-2 text-sm rounded-lg bg-red-500 text-white hover:bg-red-600 disabled:opacity-50"
                >
                  틀림
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
