import { useEffect, useRef, useState } from "react";
import LectureButton, { useLectures } from "../components/LectureButton";
import { clearDraft, formatRemaining, loadDraft, saveDraft, startedAt } from "../lib/draft";
import MathText from "../components/MathText";
import MathAnswerInput from "../components/MathAnswerInput";
import PhotoAnswerButton from "../components/PhotoAnswerButton";
import { answerDisplay } from "../lib/math-preview";
import {
  getAssessment,
  submitAnswers,
  getSubmissionResult,
  type WorksheetSolveItem,
  type GradeResult,
  type PhotoFillResponse,
} from "../lib/api";

interface Props {
  assignmentId: string;
  title: string;
  initialDone?: boolean; // 이미 제출한 과제 → 결과 보기 모드
  onDone: () => void;
}

const CIRCLE = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"];

export default function Solve({ assignmentId, title, initialDone, onDone }: Props) {
  const [wsItems, setWsItems] = useState<WorksheetSolveItem[]>([]);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Record<string, string>>({});
  // 사진으로 채운 뒤 학생이 꼭 볼 번호(check = 애매함, missing = 못 읽음). 그 답을 고치면 표시가 사라진다
  const [photoMarks, setPhotoMarks] = useState<Record<string, "check" | "missing">>({});
  const [photoNote, setPhotoNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<GradeResult | null>(null);
  const lectures = useLectures((result?.results ?? []).map((r) => r.refId)); // 해설강의(제출 뒤에만 온다)
  const [err, setErr] = useState("");
  // 제한 시간(분)과 남은 시간 표시. 다 되면 자동 제출.
  const [timeLimit, setTimeLimit] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<{ text: string; left: number } | null>(null);
  const [restored, setRestored] = useState(0);
  const autoSubmitted = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        // 이미 제출한 과제면 저장된 결과만 보여준다(재채점 없음).
        if (initialDone) {
          const r = await getSubmissionResult(assignmentId);
          if (r.submitted) {
            setResult(r as GradeResult);
            return;
          }
        }
        const d = await getAssessment(assignmentId);
        setTimeLimit(d.timeLimit ?? null);
        // 풀다 만 답이 있으면 되살린다
        const draft = loadDraft(assignmentId);
        if (Object.keys(draft).length) {
          setSelected(draft);
          setRestored(Object.values(draft).filter((v) => v.trim()).length);
        }
        setWsItems(d.items);
        setFileUrl(d.fileUrl ?? null);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "불러오기 실패");
      } finally {
        setLoading(false);
      }
    })();
  }, [assignmentId, initialDone]);

  // 고를 때마다 임시 저장
  useEffect(() => {
    if (!result) saveDraft(assignmentId, selected);
  }, [assignmentId, selected, result]);

  // 타이머: 처음 연 때부터 센다(껐다 켜도 이어짐). 0이 되면 한 번만 자동 제출.
  useEffect(() => {
    if (!timeLimit || result || loading) return;
    const started = startedAt(assignmentId);
    const tick = () => setRemaining(formatRemaining(timeLimit, started));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [assignmentId, timeLimit, result, loading]);
  useEffect(() => {
    if (remaining && remaining.left === 0 && !result && !submitting && !autoSubmitted.current) {
      autoSubmitted.current = true;
      submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 시간이 다 된 순간 한 번만
  }, [remaining?.left]);

  const total = wsItems.length;
  const answeredCount = Object.values(selected).filter((v) => v.trim() !== "").length;

  // 답 하나 고르기·고치기(사진 표시도 지운다)
  function pick(itemId: string, v: string) {
    setSelected((p) => ({ ...p, [itemId]: v }));
    setPhotoMarks((m) => {
      if (!m[itemId]) return m;
      const next = { ...m };
      delete next[itemId];
      return next;
    });
  }

  // 사진 읽기 결과 → 빈 답 칸만 채우고, 애매한·못 읽은 번호는 노란색으로
  function applyPhoto(r: PhotoFillResponse) {
    const byNumber = new Map(wsItems.map((it) => [it.number, it.itemId]));
    const marks: Record<string, "check" | "missing"> = {};
    const add: Record<string, string> = {};
    let filled = 0;
    let kept = 0;
    for (const f of r.fills) {
      const id = f.itemId ?? byNumber.get(f.number);
      if (!id) continue;
      if ((selected[id] ?? "").trim()) {
        kept++;
        continue;
      }
      if (f.value) {
        add[id] = f.value;
        filled++;
      }
      if (f.status === "check" || !f.value) marks[id] = f.value ? "check" : "missing";
    }
    for (const n of r.missing) {
      const id = byNumber.get(n);
      if (id && !(selected[id] ?? "").trim()) marks[id] = "missing";
    }
    setSelected((p) => ({ ...p, ...add }));
    setPhotoMarks(marks);
    const parts = [`답 ${filled}개를 채웠어요.`];
    if (kept) parts.push(`이미 적은 답 ${kept}개는 그대로 뒀어요.`);
    if (Object.keys(marks).length) parts.push(`노란 번호 ${Object.keys(marks).length}개는 꼭 확인해 주세요.`);
    if (r.extra.length) parts.push(`${r.extra.join(", ")}번은 이 숙제에 없어서 뺐어요.`);
    setPhotoNote(parts.join(" "));
  }

  const markRing = (id: string) => (photoMarks[id] ? " ring-2 ring-amber-400 bg-amber-50" : "");
  const markText = (id: string) =>
    photoMarks[id] ? (
      <span className="text-[11px] font-medium text-amber-700" data-testid="photo-mark">
        {photoMarks[id] === "missing" ? "⚠ 사진에서 못 읽었어요" : "⚠ 맞게 읽었는지 확인해 주세요"}
      </span>
    ) : null;

  async function submit() {
    setSubmitting(true);
    setErr("");
    try {
      const answers = wsItems.map((it) => ({
        questionId: it.itemId,
        selected: selected[it.itemId] ?? "",
      }));
      const r = await submitAnswers(assignmentId, answers);
      clearDraft(assignmentId);
      setResult(r);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "제출 실패");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f6f5] pb-28">
      <header className="bg-[#245B3E] text-white px-5 py-4 flex items-center gap-3 sticky top-0 z-10">
        <button onClick={onDone} className="text-white/80 text-lg leading-none">
          ‹
        </button>
        <span className="font-semibold truncate flex-1">{title}</span>
        {remaining && !result && (
          <span
            className={`text-sm font-mono px-2 py-0.5 rounded-lg ${
              remaining.left <= 5 * 60_000 ? "bg-red-500 text-white" : "bg-white/15"
            }`}
            aria-label="남은 시간"
          >
            ⏱ {remaining.text}
          </span>
        )}
      </header>

      <main className="p-4 max-w-md mx-auto space-y-4">
        {!result && restored > 0 && (
          <p className="text-xs text-gray-600 bg-white rounded-xl px-3 py-2 shadow-sm">
            지난번에 고른 답 {restored}개를 되살렸어요. 이어서 풀면 돼요.
          </p>
        )}
        {result && (
          <div className="bg-white rounded-2xl p-5 shadow-sm">
            <div className="text-center">
              <p className="text-sm text-gray-500">채점 결과</p>
              <p className="text-4xl font-bold text-[#245B3E] mt-1">{result.rate}%</p>
              <p className="text-sm text-gray-600 mt-1">
                {result.correctCount}/{result.itemCount}문항 정답 · {result.score}/
                {result.totalPoints}점
              </p>
              {result.alreadySubmitted && (
                <p className="text-xs text-gray-400 mt-2">
                  이미 제출한 과제입니다. 재채점은 선생님만 가능합니다.
                </p>
              )}
            </div>

            {/* 문항별 정답/오답 */}
            {result.results && result.results.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-gray-100 pt-4">
                <p className="text-sm font-semibold text-gray-700">문항별 결과</p>
                {result.results.map((r) => (
                  <div
                    key={r.refId}
                    className={`rounded-xl p-3 border ${
                      r.review
                        ? "border-amber-200 bg-amber-50"
                        : r.isCorrect
                          ? "border-green-100 bg-green-50"
                          : "border-red-100 bg-red-50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-800">
                        {r.label}{" "}
                        {r.review ? (
                          <span className="text-amber-700">선생님 확인 중</span>
                        ) : (
                          <span className={r.isCorrect ? "text-green-600" : "text-red-500"}>
                            {r.isCorrect ? "○ 정답" : "✕ 오답"}
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-2">
                        <LectureButton lecture={lectures[r.refId]} label={r.label} />
                        <span className="text-xs font-semibold text-gray-600">
                          {r.review ? `?/${r.maxPoints}점` : `${r.points}/${r.maxPoints}점`}
                        </span>
                      </span>
                    </div>
                    {!r.writing && (
                      <p className="text-xs text-gray-600 mt-1">
                        내 답: <b>{r.selected ? <MathText text={answerDisplay(r.selected)} /> : "미응답"}</b>
                        {!r.isCorrect && !r.review && r.correct && (
                          <>
                            {" "}· 정답: <b className="text-green-700"><MathText text={answerDisplay(r.correct)} /></b>
                          </>
                        )}
                        {r.review && <span className="block mt-1 text-amber-700">답을 자동으로 판단하지 못해 선생님이 확인하고 점수를 정해요.</span>}
                      </p>
                    )}
                    {r.writing && r.feedback && (
                      <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                        {r.feedback}
                      </p>
                    )}
                    {!r.isCorrect && r.explanation && (
                      <details className="mt-2">
                        <summary className="text-xs text-[#245B3E] cursor-pointer">해설 보기</summary>
                        <p className="text-xs text-gray-700 mt-1 leading-relaxed whitespace-pre-wrap bg-white/70 rounded-lg p-2">
                          {r.explanation}
                        </p>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={onDone}
              className="mt-4 w-full py-3 rounded-xl bg-[#245B3E] text-white font-medium text-sm"
            >
              목록으로 (성취도 반영됨)
            </button>
          </div>
        )}

        {err && <p className="text-sm text-red-500">{err}</p>}

        {!loading && !result && wsItems.length > 0 && <PhotoAnswerButton assignmentId={assignmentId} onResult={applyPhoto} />}
        {!result && photoNote && (
          <p className="text-xs text-gray-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2" data-testid="photo-note">
            {photoNote}
          </p>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl p-6 text-center text-gray-400 text-sm shadow-sm">
            불러오는 중...
          </div>
        ) : result ? null : wsItems.some((it) => it.problemLatex) ? (
          // 문제은행으로 만든 학습지: 문제마다 카드(본문·그림·답)
          wsItems.map((it) => (
            <div key={it.itemId} className={`bg-white rounded-2xl p-4 shadow-sm space-y-3${markRing(it.itemId)}`}>
              <div className="flex items-start gap-2">
                <span className="w-6 h-6 rounded-full bg-[#245B3E] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {it.number}
                </span>
                <div className="text-sm text-gray-800 leading-relaxed min-w-0 flex-1">
                  {it.problemLatex ? (
                    <MathText text={it.problemLatex} />
                  ) : (
                    <span className="text-gray-400">{it.paperOnly ? "종이 학습지의 같은 번호 문제를 풀고 답을 고르세요" : "(문제 본문 없음)"}</span>
                  )}
                </div>
              </div>
              {it.figure && <img src={it.figure} alt={`${it.number}번 그림`} className="max-w-full mx-auto rounded-lg" />}
              {markText(it.itemId)}
              {it.choicesCount ? (
                <div className="flex gap-2 flex-wrap justify-center">
                  {CIRCLE.slice(0, it.choicesCount).map((label) => {
                    const on = selected[it.itemId] === label;
                    return (
                      <button
                        key={label}
                        onClick={() => pick(it.itemId, label)}
                        className={`w-10 h-10 rounded-full text-base font-bold ${
                          on ? "bg-[#245B3E] text-white" : "bg-gray-100 text-gray-500"
                        }`}
                        aria-label={`${it.number}번 ${label}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <MathAnswerInput
                  value={selected[it.itemId] ?? ""}
                  onChange={(v) => pick(it.itemId, v)}
                  label={`${it.number}번 답`}
                />
              )}
            </div>
          ))
        ) : (
          <>
            {/* 문제지 파일 */}
            {fileUrl ? (
              <a href={fileUrl} target="_blank" rel="noreferrer">
                <img
                  src={fileUrl}
                  alt="문제지"
                  className="w-full rounded-2xl border border-gray-200"
                />
              </a>
            ) : (
              <div className="bg-white rounded-2xl p-4 text-center text-gray-400 text-sm shadow-sm">
                문제지 파일이 없습니다. 배포된 문제지를 참고해 답을 입력하세요.
              </div>
            )}
            {/* 답 마킹 */}
            <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
              <p className="text-sm font-medium text-gray-800">답안 마킹</p>
              {wsItems.map((it) => (
                <div key={it.itemId} className={`flex items-center gap-3 flex-wrap rounded-xl p-1${markRing(it.itemId)}`}>
                  <span className="w-6 h-6 rounded-full bg-[#245B3E] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {it.number}
                  </span>
                  {it.choicesCount ? (
                    <div className="flex gap-1 flex-wrap">
                      {CIRCLE.slice(0, it.choicesCount).map((label) => {
                        const on = selected[it.itemId] === label;
                        return (
                          <button
                            key={label}
                            onClick={() => pick(it.itemId, label)}
                            className={`w-8 h-8 rounded-full text-sm font-bold ${
                              on
                                ? "bg-[#245B3E] text-white"
                                : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 min-w-0">
                      <MathAnswerInput
                        value={selected[it.itemId] ?? ""}
                        onChange={(v) => pick(it.itemId, v)}
                        label={`${it.number}번 답`}
                      />
                    </div>
                  )}
                  {markText(it.itemId) && <div className="w-full pl-9">{markText(it.itemId)}</div>}
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {!result && !loading && total > 0 && (
        <div className="fixed bottom-0 inset-x-0 p-4 bg-gradient-to-t from-[#f4f6f5] to-transparent">
          <div className="max-w-md mx-auto">
            <button
              onClick={submit}
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-[#245B3E] text-white font-semibold disabled:opacity-50 shadow-lg"
            >
              {submitting
                ? "채점 중..."
                : `제출하고 채점 (${answeredCount}/${total})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
