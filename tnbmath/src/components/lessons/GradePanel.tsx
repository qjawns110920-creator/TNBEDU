"use client";

// 선생님 터치 채점 창: 문항마다 정답을 보고 O / X를 누른다(같은 것을 다시 누르면 취소). 누를 때마다 바로 저장.
// 학생이 앱에서 낸 답이 있으면 같이 보여 준다. '해설'을 누르면 문제와 해설이 펼쳐진다.
import { useEffect, useRef, useState } from "react";
import MathText from "@/components/MathText";
import { answerDisplay } from "@/lib/math-preview";
import ProblemCard, { type CardProblem } from "@/components/math/ProblemCard";
import { gradeLabel, type Mark } from "@/lib/teacher-marks";
import LectureButton, { useLectureFlags } from "@/components/lecture/LectureButton";

interface Item {
  refId: string;
  number: number;
  correct: string;
  maxPoints: number;
  selected: string;
  mark: Mark;
  review: boolean;
  problem: (CardProblem & { solution: string | null }) | null;
}
interface View {
  assignment: { id: string; title: string; assignedAt: string; dueAt: string | null };
  student: { id: string; name: string } | null;
  status: string | null;
  submittedByStudent: boolean;
  items: Item[];
  summary: { score: number; totalPoints: number; marked: number; itemCount: number; complete: boolean };
}


export default function GradePanel({
  assignmentId,
  studentId,
  onClose,
  onChanged,
}: {
  assignmentId: string;
  studentId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const url = `/api/assignments/${assignmentId}/students/${studentId}/marks`;
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(0);
  const [openSol, setOpenSol] = useState<Set<string>>(new Set());
  const queue = useRef<Promise<unknown>>(Promise.resolve()); // 누른 순서대로 저장
  const changed = useRef(false);
  const lectureFlags = useLectureFlags((view?.items ?? []).flatMap((it) => (it.problem ? [it.problem.id] : [])), 0, studentId);

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "불러오지 못했어요.");
        if (!cancelled) setView(d);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "오류"));
    return () => {
      cancelled = true;
    };
  }, [url]);

  function send(marks: { refId: string; mark: Mark }[]) {
    // 화면은 바로 바꾸고, 저장은 차례로
    setView((v) => (v ? { ...v, items: v.items.map((it) => { const m = marks.find((x) => x.refId === it.refId); return m ? { ...it, mark: m.mark, review: m.mark === null && it.review } : it; }) } : v));
    setSaving((n) => n + 1);
    changed.current = true;
    queue.current = queue.current
      .then(async () => {
        const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ marks }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "저장하지 못했어요.");
        // 점수·상태만 서버 값으로(문항 표시는 그 사이 더 누른 것을 지키려고 그대로 둔다)
        setView((v) => (v ? { ...v, summary: d.summary, status: d.status } : v));
        setError("");
      })
      .catch((e) => setError(`${e instanceof Error ? e.message : "오류"} — 창을 닫았다 다시 열어 확인해 주세요.`))
      .finally(() => setSaving((n) => n - 1));
  }

  function tap(it: Item, mark: "O" | "X") {
    send([{ refId: it.refId, mark: it.mark === mark ? null : mark }]);
  }
  function all(mark: Mark) {
    if (!view) return;
    if (mark === null && !confirm("모든 문항의 채점을 지울까요?")) return;
    send(view.items.map((it) => ({ refId: it.refId, mark })));
  }
  function close() {
    if (saving > 0) return;
    if (changed.current) onChanged();
    onClose();
  }

  // 화면에서 바로 보이는 점수(서버 저장 전에도)
  const live = view
    ? view.items.reduce(
        (s, it) => ({ score: s.score + (it.mark === "O" ? it.maxPoints : 0), marked: s.marked + (it.mark ? 1 : 0) }),
        { score: 0, marked: 0 }
      )
    : null;
  const total = view?.summary.totalPoints ?? 0;
  const btn = "px-3 py-1.5 rounded-lg border text-sm disabled:opacity-40";

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex justify-end" onClick={close}>
      <div role="dialog" aria-label="채점" className="bg-white w-full max-w-2xl h-full flex flex-col shadow-xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-3 px-5 py-4 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="font-bold text-gray-900 truncate">{view?.assignment.title ?? "채점"}</h3>
            <p className="text-xs text-gray-500">
              {view?.student?.name}
              {view?.submittedByStudent ? " · 학생 앱에서 제출함" : " · 종이로 푼 숙제"}
            </p>
          </div>
          {view && live && (
            <span className="ml-auto rounded-lg bg-gray-100 px-3 py-1.5 font-bold text-gray-800" data-testid="grade-score">
              {live.marked === view.items.length ? gradeLabel({ status: "graded", score: live.score, totalPoints: total, itemCount: view.items.length }) : `채점 중 ${live.marked}/${view.items.length} · ${live.score}점`}
            </span>
          )}
          <button onClick={close} className={`${view ? "" : "ml-auto"} text-2xl leading-none text-gray-500 hover:text-gray-900`} aria-label="닫기">
            ×
          </button>
        </header>
        <div className="flex flex-wrap items-center gap-2 px-5 py-3 bg-gray-50 border-b border-gray-100">
          <span className="text-xs text-gray-500">{saving > 0 ? "저장 중…" : "채점 기록은 누를 때마다 저장돼요."}</span>
          <span className="ml-auto" />
          <button onClick={() => all(null)} disabled={!view} className={`${btn} border-gray-300 text-gray-600 bg-white`}>
            전체 취소
          </button>
          <button onClick={() => all("O")} disabled={!view} className={`${btn} border-emerald-400 text-emerald-700 bg-white`}>
            전체 정답
          </button>
          <button onClick={() => all("X")} disabled={!view} className={`${btn} border-rose-300 text-rose-600 bg-white`}>
            전체 오답
          </button>
        </div>
        {error && <p className="px-5 py-2 text-sm text-red-600 bg-red-50">{error}</p>}
        {!view && !error && <p className="p-5 text-sm text-gray-400">불러오는 중…</p>}
        <ol className="flex-1 overflow-y-auto" data-testid="grade-items">
          {view?.items.map((it) => (
            <li key={it.refId} className="border-b border-gray-100">
              <div className="flex items-center gap-3 px-5 py-3">
                <span className="w-10 shrink-0 text-sm text-gray-500">{it.number}번</span>
                <div className="flex-1 min-w-0">
                  <div className="text-base">
                    <MathText text={it.correct} />
                  </div>
                  {it.selected.trim() && (
                    <div className={`text-xs mt-0.5 ${it.mark === "X" ? "text-rose-600" : "text-gray-500"}`}>
                      학생 답: <MathText text={answerDisplay(it.selected)} />
                    </div>
                  )}
                  {it.review && it.mark === null && <div className="text-xs mt-0.5 text-amber-700">확인 필요</div>}
                </div>
                {it.problem && (
                  <LectureButton problemId={it.problem.id} has={!!lectureFlags.flags[it.problem.id]} title={`${it.number}번`} onChanged={(v) => lectureFlags.set(it.problem!.id, v)} watched={lectureFlags.watchedOf(it.problem.id)} />
                )}
                {it.problem && (
                  <button
                    onClick={() =>
                      setOpenSol((s) => {
                        const n = new Set(s);
                        if (n.has(it.refId)) n.delete(it.refId);
                        else n.add(it.refId);
                        return n;
                      })
                    }
                    aria-expanded={openSol.has(it.refId)}
                    className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-gray-50"
                  >
                    {openSol.has(it.refId) ? "접기" : "해설"}
                  </button>
                )}
                <button
                  onClick={() => tap(it, "O")}
                  aria-label={`${it.number}번 정답`}
                  aria-pressed={it.mark === "O"}
                  className={`w-11 h-11 rounded-full border-2 text-lg font-bold ${it.mark === "O" ? "border-emerald-600 bg-emerald-600 text-white" : "border-gray-300 text-gray-300 hover:border-emerald-400"}`}
                >
                  O
                </button>
                <button
                  onClick={() => tap(it, "X")}
                  aria-label={`${it.number}번 오답`}
                  aria-pressed={it.mark === "X"}
                  className={`w-11 h-11 rounded-full border-2 text-lg font-bold ${it.mark === "X" ? "border-rose-500 bg-rose-500 text-white" : "border-gray-300 text-gray-300 hover:border-rose-400"}`}
                >
                  X
                </button>
              </div>
              {it.problem && openSol.has(it.refId) && (
                <div className="px-5 pb-4">
                  <ProblemCard problem={it.problem} number={it.number}>
                    <div className="flex gap-3 border-t border-dashed border-gray-200 pt-2">
                      <span className="shrink-0 h-fit rounded bg-sky-50 text-sky-700 text-xs px-1.5 py-0.5">해설</span>
                      {it.problem.solution?.trim() ? (
                        <div className="text-sm min-w-0">
                          <MathText text={it.problem.solution} />
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">해설 없음</span>
                      )}
                    </div>
                  </ProblemCard>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
