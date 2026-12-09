"use client";

// 학습지 구성 화면: 왼쪽에서 문제를 찾아 담고(직접 고르기·자동 만들기), 오른쪽에서 순서·정답·배점을 정해 저장한다.
// 저장하면 바로 인쇄하거나 반에 숙제로 낼 수 있다.
import { Suspense, useEffect, useMemo, useState } from "react";
import FavoriteStar, { useFavorites } from "@/components/math/FavoriteStar";
import WorksheetPlanner from "@/components/worksheets/WorksheetPlanner";
import Link from "next/link";
import { WORKSHEET_CATEGORIES } from "@/lib/worksheet-summary";
import { useSearchParams } from "next/navigation";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import VariantPanel from "@/components/math/VariantPanel";
import { canMakeVariant } from "@/lib/math-variant";
import { effectiveFigureId } from "@/lib/figure-svg";
import TwinDrawer from "@/components/worksheets/TwinDrawer";
import ProblemCard from "@/components/math/ProblemCard";
import MathText from "@/components/MathText";
import AnswerInput from "@/components/math/AnswerInput";
import { answerView } from "@/lib/math-answer-view";
import { runAutoAnswer } from "@/lib/auto-type-client";
import MathTypePicker from "@/components/math/MathTypePicker";
import { answerFromStoredValue, detectChoicesCount, normalizeAnswer } from "@/lib/math-worksheet";
import { hiddenFromStudents, SOURCE_TYPES } from "@/lib/content-policy";
import { DIFFICULTIES, distributePoints } from "@/lib/worksheet-compose";

interface Problem {
  id: string;
  source: string | null;
  sourceType: string | null;
  grade: string | null;
  unit: string | null;
  difficulty: string | null;
  number: number | null;
  problemLatex: string;
  answer: string | null;
  answerSource?: string | null; // "정답지" | "AI풀이" | "선생님"
  solution?: string | null; // 해설
  typeCode: string | null;
  figureImageId?: string | null;
  figureRedrawImageId?: string | null;
  useFigureRedraw?: boolean | null;
}

// 학습지에 담긴 한 문항
interface Row {
  problem: Problem;
  answer: string;
  points: number;
}

const GRADES = ["초1", "초2", "초3", "초4", "초5", "초6", "중1", "중2", "중3", "고1", "고2", "고3"];
const SELECTION_KEY = "mathbank-selection"; // 문제은행 화면에서 고른 문제(순서대로)
const DRAFT_KEY = "worksheet-compose-draft"; // 만들다 만 학습지(이 컴퓨터에만)

function rowOf(p: Problem): Row {
  const cc = detectChoicesCount(p.problemLatex);
  return { problem: p, answer: p.answer ? answerFromStoredValue(p.answer, cc, p.problemLatex) : "", points: 1 };
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 못 해도 화면은 동작 */
  }
}

export default function WorksheetComposePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">불러오는 중...</div>}>
      <Composer />
    </Suspense>
  );
}

function Composer() {
  const searchParams = useSearchParams();
  const fromBank = searchParams.get("from") === "bank";

  const [title, setTitle] = useState("수학 학습지");
  const [grade, setGrade] = useState("");
  const [category, setCategory] = useState(""); // 분류(내신대비 등), 비우면 분류 없음
  const [rows, setRows] = useState<Row[]>([]);
  const [restored, setRestored] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [answerNote, setAnswerNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ id: string; title: string } | null>(null);
  // 1단계(범위·조건 고르기) → 2단계(다듬기). 담은 문제가 있으면 2단계부터
  const [step, setStep] = useState<"plan" | "edit" | null>(null);

  // 처음 열 때: 문제은행에서 고른 문제를 이어 오거나, 만들다 만 학습지를 되살린다
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (fromBank) {
        const ids = readLocal<string[]>(SELECTION_KEY, []).filter((x) => typeof x === "string");
        if (ids.length > 0) {
          const d = await (await fetch(`/api/math-problems?ids=${ids.join(",")}`)).json();
          if (!cancelled) {
            setRows((d.problems as Problem[]).map(rowOf));
            setMsg(`문제은행에서 고른 ${d.problems.length}문제를 가져왔어요.`);
            if (d.problems.length) setStep("edit");
          }
        }
      } else {
        const draft = readLocal<{ title: string; grade: string; category?: string; rows: Row[] } | null>(DRAFT_KEY, null);
        if (draft && Array.isArray(draft.rows) && draft.rows.length > 0 && !cancelled) {
          setTitle(draft.title);
          setGrade(draft.grade);
          setCategory(draft.category ?? "");
          setRows(draft.rows);
          setMsg(`만들던 학습지(${draft.rows.length}문제)를 이어서 보여 드려요.`);
          setStep("edit");
        }
      }
      if (!cancelled) {
        setRestored(true);
        setStep((s) => s ?? "plan");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fromBank]);

  // 만드는 중인 학습지를 이 컴퓨터에 임시 저장(창을 닫아도 이어서)
  useEffect(() => {
    if (!restored || saved) return;
    writeLocal(DRAFT_KEY, rows.length ? { title, grade, category, rows } : null);
  }, [restored, saved, title, grade, category, rows]);

  const inSheet = useMemo(() => new Set(rows.map((r) => r.problem.id)), [rows]);
  const totalPoints = rows.reduce((s, r) => s + (Number(r.points) || 0), 0);

  function add(list: Problem[], at?: number) {
    const fresh = list.filter((p) => !inSheet.has(p.id)).map(rowOf);
    if (fresh.length === 0) return 0;
    setRows((rs) => (at == null ? [...rs, ...fresh] : [...rs.slice(0, at), ...fresh, ...rs.slice(at)]));
    setSaved(null);
    return fresh.length;
  }
  function update(i: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
    setSaved(null);
  }
  function removeAt(i: number) {
    setRows((rs) => rs.filter((_, k) => k !== i));
    setSaved(null);
  }

  // 비슷한 문제: mode="add"면 그 문제 바로 뒤에 하나 더, "swap"이면 그 문제를 바꾼다
  // 정답이 빈 문제를 AI 풀이로 채우기(문제은행에도 저장)
  const blankAnswers = rows.filter((r) => !r.answer.trim()).length;
  const [answerBusy, setAnswerBusy] = useState(false);
  async function fillAnswers() {
    const ids = rows.filter((r) => !r.answer.trim()).map((r) => r.problem.id);
    if (!ids.length) return;
    setAnswerBusy(true);
    setError("");
    setAnswerNote("");
    try {
      const r = await runAutoAnswer({ ids, onProgress: (done, left) => setAnswerNote(`AI가 푸는 중… ${done}개 채움, ${left}개 남음`) });
      setRows((rs) =>
        rs.map((row) => {
          const a = r.answers[row.problem.id];
          if (!a || row.answer.trim()) return row;
          return { ...row, answer: a, problem: { ...row.problem, answer: a, answerSource: "AI풀이" } };
        })
      );
      setAnswerNote(
        `AI 풀이로 ${r.filled}개 채웠어요(노란 'AI 풀이 · 확인' 표시는 한 번 확인해 주세요).` +
          (r.failed ? ` ${r.failed}개는 두 풀이가 달라 비워 두었어요.` : "") +
          (r.figure ? ` 그림이 있는 ${r.figure}개는 직접 입력해 주세요.` : "")
      );
    } catch (e) {
      setAnswerNote(e instanceof Error ? e.message : "정답 채우기에 실패했어요.");
    } finally {
      setAnswerBusy(false);
    }
  }

  // 쌍둥이·유사 창(담은 문제 하나). 문제 id로 기억해 순서를 바꿔도 같은 문제를 가리킨다
  const [twinId, setTwinId] = useState<string | null>(null);
  const twinIndex = twinId ? rows.findIndex((r) => r.problem.id === twinId) : -1;

  // 학습지 전체를 쌍둥이로(재시험지). 쌍둥이가 없는 문제는 그대로 둔다
  const [twinBusy, setTwinBusy] = useState(false);
  async function swapAllTwins() {
    if (!rows.length) return;
    setError("");
    setMsg("");
    setTwinBusy(true);
    try {
      const res = await fetch("/api/math-problems/twins/swap-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: rows.map((r) => r.problem.id) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "바꾸지 못했어요.");
      const picks: (Problem | null)[] = d.problems;
      const changed = picks.filter(Boolean).length;
      // 배점은 그대로 두고 문제·정답만 바꾼다
      setRows(rows.map((r, i) => (picks[i] ? { ...rowOf(picks[i] as Problem), points: r.points } : r)));
      setSaved(null);
      const miss: number[] = d.missing ?? [];
      setMsg(
        changed === 0
          ? "쌍둥이 문제가 있는 문항이 없어요. 담은 문제의 AI 변형으로 쌍둥이를 만들 수 있어요."
          : `${changed}문제를 쌍둥이로 바꿨어요.` + (miss.length ? ` ${miss.map((i) => i + 1).join(", ")}번은 쌍둥이가 없어 그대로 뒀어요.` : "") + " 제목을 바꿔 새 학습지로 저장하세요."
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "바꾸지 못했어요.");
    } finally {
      setTwinBusy(false);
    }
  }

  async function save() {
    setError("");
    if (!title.trim()) return setError("학습지 제목을 입력해 주세요.");
    if (rows.length === 0) return setError("담은 문제가 없어요.");
    const empty = rows.map((r, i) => (r.answer.trim() ? null : i + 1)).filter(Boolean);
    if (empty.length > 0) return setError(`${empty.join(", ")}번 정답이 비어 있어요(채점에 필요).`);
    setSaving(true);
    try {
      const res = await fetch("/api/worksheets/from-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          grade: grade || undefined,
          category: category || undefined,
          items: rows.map((r) => ({ mathProblemId: r.problem.id, answer: r.answer.trim(), points: Number(r.points) || 1 })),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "저장하지 못했어요.");
      setSaved(d.worksheet);
      writeLocal(DRAFT_KEY, null);
      if (fromBank) writeLocal(SELECTION_KEY, null); // 문제은행 선택도 비운다
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  function startOver() {
    if (rows.length && !saved && !confirm("담은 문제를 모두 비우고 새로 시작할까요?")) return;
    setRows([]);
    setSaved(null);
    setTitle("수학 학습지");
    setMsg("");
    writeLocal(DRAFT_KEY, null);
    setStep("plan");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/worksheets" className="text-sm text-gray-500 hover:text-gray-700">
          &larr; 학습지 목록
        </Link>
        <h2 className="text-2xl font-bold text-gray-900 mr-auto">학습지 만들기</h2>
        <button onClick={startOver} className="text-sm px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50">
          새로 시작
        </button>
      </div>

      {/* 단계 표시 */}
      <ol className="flex items-center gap-2 text-sm" aria-label="만들기 단계">
        {[
          ["plan", "1. 범위와 조건 고르기"],
          ["edit", "2. 다듬고 저장하기"],
        ].map(([k, label], i) => (
          <li key={k} className="flex items-center gap-2">
            {i > 0 && <span className="text-gray-300">→</span>}
            <button
              onClick={() => setStep(k as "plan" | "edit")}
              aria-current={step === k ? "step" : undefined}
              className={`px-3 py-1.5 rounded-full ${step === k ? "bg-emerald-700 text-white font-semibold" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
            >
              {label}
            </button>
          </li>
        ))}
      </ol>

      {msg && <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{msg}</p>}

      {step === null ? (
        <div className="p-8 text-center text-gray-400">불러오는 중...</div>
      ) : step === "plan" ? (
        <WorksheetPlanner
          sheetIds={[...inSheet]}
          hasRows={rows.length > 0}
          onSkip={() => setStep("edit")}
          onPicked={(list, note, mode, pickedGrade) => {
            const fresh = (list as unknown as Problem[]).map(rowOf);
            if (mode === "replace") setRows(fresh);
            else setRows((rs) => [...rs, ...fresh.filter((f) => !rs.some((r) => r.problem.id === f.problem.id))]);
            setSaved(null);
            if (pickedGrade && !grade && GRADES.includes(pickedGrade)) setGrade(pickedGrade);
            setMsg(note);
            setStep("edit");
            window.scrollTo({ top: 0 });
          }}
        />
      ) : (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-start">
        {/* 왼쪽: 문제 찾기 */}
        <div className="space-y-4 min-w-0">
          <button
            onClick={() => setStep("plan")}
            className="w-full text-left bg-white rounded-xl shadow-sm border border-gray-100 p-4 hover:border-emerald-300"
          >
            <span className="font-semibold text-gray-800">← 범위와 조건으로 다시 고르기</span>
            <span className="block text-xs text-gray-500 mt-1">단원·유형을 체크하고 문제 수·난이도를 정해 새로 담거나 뒤에 더해요.</span>
          </button>
          <AiVariantSlot />
          <BankBrowser inSheet={inSheet} onAdd={(p) => add([p])} />
        </div>

        {/* 오른쪽: 학습지 */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 space-y-3 min-w-0 lg:sticky lg:top-4">
          <div className="grid grid-cols-4 gap-2">
            <input
              id="ws-title"
              aria-label="학습지 제목"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setSaved(null);
              }}
              className="col-span-2 border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
            <select
              aria-label="학년"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              className="border border-gray-300 rounded-lg px-2 py-2 text-sm"
            >
              <option value="">학년 없음</option>
              {GRADES.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            <select
              aria-label="분류"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="border border-gray-300 rounded-lg px-2 py-2 text-sm"
            >
              <option value="">분류 없음</option>
              {WORKSHEET_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-gray-800">
              {rows.length}문제 · 총 {totalPoints}점
            </span>
            {blankAnswers > 0 && (
              <button
                onClick={fillAnswers}
                disabled={answerBusy}
                className="text-xs px-2 py-1 rounded border border-amber-400 text-amber-800 bg-amber-50 hover:bg-amber-100 disabled:opacity-50"
                title="정답이 빈 문제를 AI가 두 번 따로 풀어, 답이 같을 때만 채워요(그림 문제 제외)"
              >
                {answerBusy ? "AI가 푸는 중…" : `정답 빈 문제 ${blankAnswers}개 AI로 채우기`}
              </button>
            )}
            <button
              disabled={rows.length === 0 || twinBusy}
              onClick={swapAllTwins}
              data-testid="swap-all-twins"
              title="담은 문제를 모두 숫자만 다른 쌍둥이 문제로 바꿔요(같은 학습지로 재시험지를 만들 때). 배점은 그대로예요."
              className="text-xs px-2 py-1 rounded border border-emerald-400 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"
            >
              {twinBusy ? "바꾸는 중…" : "전체 쌍둥이로 바꾸기"}
            </button>
            <button
              disabled={rows.length === 0}
              onClick={() => {
                const pts = distributePoints(100, rows.length);
                setRows((rs) => rs.map((r, i) => ({ ...r, points: pts[i] })));
              }}
              className="ml-auto text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40"
            >
              100점 만점으로 나누기
            </button>
            <button
              disabled={rows.length === 0}
              onClick={() => setRows((rs) => rs.map((r) => ({ ...r, points: 1 })))}
              className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40"
            >
              모두 1점
            </button>
          </div>

          {rows.length === 0 ? (
            <p className="text-sm text-gray-400 py-10 text-center">
              왼쪽 &quot;직접 고르기&quot;에서 문제를 누르거나, 1단계 &quot;범위와 조건 고르기&quot;로 한 번에 담으세요.
            </p>
          ) : (
            <SheetList rows={rows} setRows={setRows} onUpdate={update} onRemove={removeAt} onSimilar={(i) => setTwinId(rows[i].problem.id)} onAddAfter={(i, p) => add([p], i + 1)} />
          )}
          {twinIndex >= 0 && (
            <TwinDrawer
              number={twinIndex + 1}
              target={rows[twinIndex].problem}
              sheetIds={rows.map((r) => r.problem.id)}
              onSwap={(p) => {
                update(twinIndex, { ...rowOf(p), points: rows[twinIndex].points });
                setTwinId(p.id); // 창은 바꾼 문제 기준으로 계속
              }}
              onAdd={(p) => add([p], twinIndex + 1)}
              onClose={() => setTwinId(null)}
            />
          )}

          <p className="text-xs text-gray-500">
            문제를 끌어서 순서를 바꿔요. 객관식 정답은 번호로 적어도 돼요(3 → ③).
          </p>

          {answerNote && <p className="text-xs text-amber-800" data-testid="answer-note">{answerNote}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}

          {saved ? (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 space-y-2">
              <p className="text-sm text-emerald-900 font-medium">&quot;{saved.title}&quot;을 저장했어요.</p>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/worksheets/${saved.id}/print`}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-gray-800 text-white hover:bg-gray-900"
                >
                  인쇄하기
                </Link>
                <Link
                  href={`/worksheets?assign=${saved.id}`}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  반에 숙제로 내기
                </Link>
              </div>
            </div>
          ) : (
            <button
              onClick={save}
              disabled={saving || rows.length === 0}
              className="w-full px-4 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {saving ? "저장 중..." : "학습지 저장"}
            </button>
          )}
        </div>
      </div>
      )}
    </div>
  );
}

// 담은 문제 보기: 문제만 / 문제 + 정답 / 문제 + 해설 + 정답 (마지막 선택을 기억)
type SheetView = "problem" | "answer" | "all";
const SHEET_VIEWS: { value: SheetView; label: string }[] = [
  { value: "problem", label: "문제만 보기" },
  { value: "answer", label: "문제 + 정답" },
  { value: "all", label: "문제 + 해설 + 정답" },
];
const SHEET_VIEW_KEY = "worksheet-sheet-view";

// 담은 문제 목록(끌어서 순서 바꾸기)
function SheetList({
  rows,
  setRows,
  onUpdate,
  onRemove,
  onSimilar,
  onAddAfter,
}: {
  rows: Row[];
  setRows: React.Dispatch<React.SetStateAction<Row[]>>;
  onUpdate: (i: number, patch: Partial<Row>) => void;
  onRemove: (i: number) => void;
  onSimilar: (i: number) => void;
  onAddAfter: (i: number, p: Problem) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setRows((rs) => {
      const from = rs.findIndex((r) => r.problem.id === active.id);
      const to = rs.findIndex((r) => r.problem.id === over.id);
      return arrayMove(rs, from, to);
    });
  }
  // 담은 문제는 화면에서 고른 뒤에만 보이므로(서버 렌더에는 없음) 처음 값을 바로 브라우저 저장값에서 읽는다
  const [view, setView] = useState<SheetView>(() => {
    const v = readLocal<string>(SHEET_VIEW_KEY, "problem");
    return SHEET_VIEWS.some((o) => o.value === v) ? (v as SheetView) : "problem";
  });
  function changeView(v: SheetView) {
    setView(v);
    writeLocal(SHEET_VIEW_KEY, v);
  }
  const noSolution = rows.filter((r) => !r.problem.solution?.trim()).length;
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <div className="flex flex-wrap items-center justify-end gap-2 mb-2 text-sm">
        {view === "all" && noSolution > 0 && <span className="text-xs text-gray-500">해설 없는 문제 {noSolution}개</span>}
        <select
          value={view}
          onChange={(e) => changeView(e.target.value as SheetView)}
          aria-label="담은 문제 보기"
          data-testid="sheet-view"
          className="border border-gray-300 rounded-lg px-2 py-1 text-sm bg-white"
        >
          {SHEET_VIEWS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <SortableContext items={rows.map((r) => r.problem.id)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
          {rows.map((r, i) => (
            <SheetRow key={r.problem.id} row={r} index={i} view={view} onUpdate={onUpdate} onRemove={onRemove} onSimilar={onSimilar} onAddAfter={onAddAfter} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SheetRow({
  row,
  index,
  view,
  onUpdate,
  onRemove,
  onSimilar,
  onAddAfter,
}: {
  row: Row;
  index: number;
  view: SheetView;
  onUpdate: (i: number, patch: Partial<Row>) => void;
  onRemove: (i: number) => void;
  onSimilar: (i: number) => void;
  onAddAfter: (i: number, p: Problem) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.problem.id });
  const [variantOpen, setVariantOpen] = useState(false);
  const p = row.problem;
  const cc = detectChoicesCount(p.problemLatex);
  const shown = cc && row.answer.trim() ? normalizeAnswer(row.answer, cc) : "";
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={isDragging ? "z-10 relative shadow-lg rounded-xl" : ""}>
      <ProblemCard
        problem={p}
        number={index + 1}
        highlight={isDragging}
        lead={
          <button
            {...attributes}
            {...listeners}
            className="cursor-grab text-gray-400 hover:text-gray-700 px-1 touch-none"
            aria-label={`${index + 1}번 끌어서 옮기기`}
          >
            ⠿
          </button>
        }
        actions={
          <>
            <button onClick={() => onSimilar(index)} className="text-emerald-700 hover:underline" data-testid="open-twins" title="숫자만 다른 쌍둥이 문제와 같은 유형의 유사 문제를 보고 교체하거나 추가해요">
              쌍둥이·유사
            </button>
            <button
              onClick={() => setVariantOpen((v) => !v)}
              aria-expanded={variantOpen}
              className="text-violet-700 hover:underline"
              title="AI로 숫자·구조를 바꾼 변형 문제를 만들어 이 문제 바로 뒤에 담아요"
            >
              {variantOpen ? "AI 변형 닫기" : "AI 변형"}
            </button>
            <button onClick={() => onRemove(index)} className="text-red-500 hover:underline">
              빼기
            </button>
          </>
        }
        side={
          <>
            {p.source && <span className="text-center text-gray-400 break-keep leading-tight">{p.source}</span>}
            {hiddenFromStudents(p.sourceType) && <span className="text-center rounded bg-gray-800 text-white px-1">학생 앱 비공개</span>}
          </>
        }
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1">
              정답
              <AnswerInput
                value={row.answer}
                onChange={(v) => onUpdate(index, { answer: v })}
                ariaLabel={`${index + 1}번 정답`}
                className={`w-44 border rounded px-1.5 py-0.5 ${row.answer.trim() ? "border-gray-300" : "border-red-400 bg-red-50"}`}
              />
            </label>
            {shown && shown !== row.answer.trim() && <span className="text-emerald-700">→ {shown}</span>}
            {p.answerSource === "AI풀이" && row.answer.trim() && p.answer && row.answer.trim() === answerFromStoredValue(p.answer, cc, p.problemLatex) && (
              <span className="px-1 rounded bg-amber-50 text-amber-700" title="AI가 두 번 따로 풀어 같은 답이 나온 정답이에요. 한 번 확인해 주세요.">
                AI 풀이 · 확인
              </span>
            )}
            <label className="flex items-center gap-1">
              배점
              <input
                type="number"
                min={1}
                max={100}
                value={row.points}
                onChange={(e) => onUpdate(index, { points: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })}
                aria-label={`${index + 1}번 배점`}
                className="w-14 border border-gray-300 rounded px-1.5 py-0.5"
              />
            </label>
          </div>
        }
      >
        {view === "all" && (
          <div className="flex gap-3 border-t border-dashed border-gray-200 pt-2" data-testid="row-solution">
            <span className="shrink-0 h-fit rounded bg-sky-50 text-sky-700 text-xs px-1.5 py-0.5">해설</span>
            {p.solution?.trim() ? (
              <div className="text-sm min-w-0">
                <MathText text={p.solution} />
                {p.answerSource === "AI풀이" && <p className="mt-1 text-xs text-amber-700">AI가 쓴 해설이에요. 한 번 확인해 주세요.</p>}
              </div>
            ) : (
              <span className="text-xs text-gray-400">해설 없음 — 정답·해설 PDF를 같은 출처로 다시 올리면 채워져요.</span>
            )}
          </div>
        )}
        {view !== "problem" && (
          <div className="flex gap-3 items-baseline" data-testid="row-answer">
            <span className="shrink-0 rounded bg-emerald-50 text-emerald-700 text-xs px-1.5 py-0.5">정답</span>
            {row.answer.trim() ? (
              <span className="text-sm">
                <MathText text={shown || answerView(row.answer)} />
              </span>
            ) : (
              <span className="text-xs text-red-500">정답 없음 — 아래 칸에 적어 주세요.</span>
            )}
          </div>
        )}
        {variantOpen && (
          <div>
            {!canMakeVariant(p).ok ? (
              <p className="text-xs text-gray-500 rounded bg-gray-50 p-2">{(canMakeVariant(p) as { reason: string }).reason}</p>
            ) : (
              <VariantPanel
                problemId={p.id}
                originalLatex={p.problemLatex}
                originalFigureId={effectiveFigureId(p)}
                saveLabel="저장하고 학습지에 담기"
                onSaved={(np) => {
                  if (np?.id) onAddAfter(index, np as Problem);
                }}
              />
            )}
          </div>
        )}
      </ProblemCard>
    </li>
  );
}

// AI 변형 문제 안내: 변형은 문제은행에서 만들고, 여기서는 "쌍둥이·유사" 창에서 담는다
function AiVariantSlot() {
  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-4 text-sm text-gray-600">
      <span className="font-semibold text-violet-900">AI 변형 문제</span> · 담은 문제의 <b>AI 변형</b>을 누르면 변형 문제를 만들어 그 문제 바로 뒤에 담아요(문제은행에도 저장).
      저장해 둔 변형은 <b>쌍둥이·유사</b> 창의 쌍둥이 목록에 나와요.
    </div>
  );
}

// 직접 고르기: 문제은행을 걸러 보고 눌러서 담는다
function BankBrowser({ inSheet, onAdd }: { inSheet: Set<string>; onAdd: (p: Problem) => void }) {
  const [type, setType] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [sourceType, setSourceType] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [list, setList] = useState<Problem[]>([]);
  const [loading, setLoading] = useState(true);
  const [favOnly, setFavOnly] = useState(false);
  const fav = useFavorites();

  useEffect(() => {
    let cancelled = false;
    const sp = new URLSearchParams();
    if (favOnly) sp.set("fav", "1");
    if (type) sp.set("type", type);
    if (difficulty) sp.set("difficulty", difficulty);
    if (sourceType) sp.set("sourceType", sourceType);
    if (query) sp.set("q", query);
    fetch(`/api/math-problems?${sp}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setList(d.problems ?? []);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [type, difficulty, sourceType, query, favOnly]);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100">
      <div className="p-4 border-b border-gray-100 space-y-2">
        <h3 className="font-semibold text-gray-800">직접 고르기</h3>
        <div className="flex flex-wrap gap-2 items-center">
          <button
            onClick={() => setFavOnly((v) => !v)}
            aria-pressed={favOnly}
            className={`px-2.5 py-1.5 text-xs rounded-lg border ${favOnly ? "border-amber-400 bg-amber-50 text-amber-800 font-semibold" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
          >
            ★ 내 즐겨찾기만
          </button>
          <MathTypePicker value={type} onChange={setType} mode="filter" compact />
          <select aria-label="난이도" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs">
            <option value="">난이도 전체</option>
            {DIFFICULTIES.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
          <select aria-label="출처 종류" value={sourceType} onChange={(e) => setSourceType(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs">
            <option value="">출처 종류 전체</option>
            {SOURCE_TYPES.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && setQuery(q.trim())}
            placeholder="문제 검색 후 Enter"
            className="flex-1 min-w-[120px] border border-gray-300 rounded-lg px-3 py-1.5 text-xs"
          />
        </div>
      </div>
      {loading ? (
        <p className="p-6 text-center text-sm text-gray-400">불러오는 중...</p>
      ) : list.length === 0 ? (
        <p className="p-6 text-center text-sm text-gray-400">
          {favOnly ? "즐겨찾는 문제가 없어요. 문제 옆 ☆를 눌러 모아 두세요." : "조건에 맞는 문제가 없어요."}
        </p>
      ) : (
        <ul className="space-y-3 p-3 bg-gray-50 max-h-[75vh] overflow-y-auto">
          {list.map((p) => {
            const added = inSheet.has(p.id);
            return (
              <li key={p.id}>
                <ProblemCard
                  problem={p}
                  dimmed={added}
                  lead={<FavoriteStar on={fav.ids.has(p.id)} onToggle={() => fav.toggle(p.id)} />}
                  actions={
                    <button
                      onClick={() => onAdd(p)}
                      disabled={added}
                      className={`px-2.5 py-1 rounded-md font-medium ${added ? "text-gray-400" : "bg-emerald-700 text-white hover:bg-emerald-800"}`}
                    >
                      {added ? "담음" : "+ 담기"}
                    </button>
                  }
                  side={p.source ? <span className="text-center text-gray-400 break-keep leading-tight">{p.source}</span> : null}
                  onBodyClick={added ? undefined : () => onAdd(p)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
