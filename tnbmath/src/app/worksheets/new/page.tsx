"use client";

// 학습지 구성 화면: 왼쪽에서 문제를 찾아 담고(직접 고르기·자동 만들기), 오른쪽에서 순서·정답·배점을 정해 저장한다.
// 저장하면 바로 인쇄하거나 반에 숙제로 낼 수 있다.
import { Suspense, useEffect, useMemo, useState } from "react";
import FavoriteStar, { useFavorites } from "@/components/math/FavoriteStar";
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
import MathText from "@/components/MathText";
import MathTypePicker from "@/components/math/MathTypePicker";
import { answerFromStoredValue, detectChoicesCount, normalizeAnswer } from "@/lib/math-worksheet";
import { hiddenFromStudents, SOURCE_TYPES } from "@/lib/content-policy";
import { DIFFICULTIES, distributePoints, type Difficulty } from "@/lib/worksheet-compose";
import { difficultyLabelOf } from "@/lib/difficulty";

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
  typeCode: string | null;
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
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ id: string; title: string } | null>(null);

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
        }
      }
      if (!cancelled) setRestored(true);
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
  async function similar(i: number, mode: "add" | "swap") {
    setError("");
    const target = rows[i].problem;
    const exclude = rows.map((r) => r.problem.id).join(",");
    const d = await (await fetch(`/api/math-problems/similar?id=${target.id}&exclude=${exclude}&limit=1`)).json();
    const p: Problem | undefined = d.problems?.[0];
    if (!p) {
      setError(d.reason || d.error || `${i + 1}번과 비슷한 문제가 문제은행에 더 없어요.`);
      return;
    }
    if (mode === "add") add([p], i + 1);
    else update(i, rowOf(p));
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

      {msg && <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-start">
        {/* 왼쪽: 문제 찾기 */}
        <div className="space-y-4 min-w-0">
          <AutoPick excludeIds={[...inSheet]} defaultGrade={grade} onPicked={(list, note) => setMsg(`${add(list)}문제를 담았어요. ${note}`)} />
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
              왼쪽에서 문제를 누르거나 &quot;자동으로 담기&quot;를 눌러 문제를 담으세요.
            </p>
          ) : (
            <SheetList rows={rows} setRows={setRows} onUpdate={update} onRemove={removeAt} onSimilar={similar} />
          )}

          <p className="text-xs text-gray-500">
            문제를 끌어서 순서를 바꿔요. 객관식 정답은 번호로 적어도 돼요(3 → ③).
          </p>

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
    </div>
  );
}

// 담은 문제 목록(끌어서 순서 바꾸기)
function SheetList({
  rows,
  setRows,
  onUpdate,
  onRemove,
  onSimilar,
}: {
  rows: Row[];
  setRows: React.Dispatch<React.SetStateAction<Row[]>>;
  onUpdate: (i: number, patch: Partial<Row>) => void;
  onRemove: (i: number) => void;
  onSimilar: (i: number, mode: "add" | "swap") => void;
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
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={rows.map((r) => r.problem.id)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
          {rows.map((r, i) => (
            <SheetRow key={r.problem.id} row={r} index={i} onUpdate={onUpdate} onRemove={onRemove} onSimilar={onSimilar} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SheetRow({
  row,
  index,
  onUpdate,
  onRemove,
  onSimilar,
}: {
  row: Row;
  index: number;
  onUpdate: (i: number, patch: Partial<Row>) => void;
  onRemove: (i: number) => void;
  onSimilar: (i: number, mode: "add" | "swap") => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.problem.id });
  const p = row.problem;
  const cc = detectChoicesCount(p.problemLatex);
  const shown = cc && row.answer.trim() ? normalizeAnswer(row.answer, cc) : "";
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`border rounded-lg p-2 bg-white ${isDragging ? "shadow-lg border-emerald-400 z-10 relative" : "border-gray-200"}`}
    >
      <div className="flex items-start gap-2">
        <button
          {...attributes}
          {...listeners}
          className="cursor-grab text-gray-400 hover:text-gray-700 px-1 pt-0.5 touch-none"
          aria-label={`${index + 1}번 끌어서 옮기기`}
        >
          ⠿
        </button>
        <span className="w-6 text-sm font-bold text-gray-700 pt-0.5">{index + 1}.</span>
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap gap-1 text-[11px]">
            {p.source && <span className="px-1.5 rounded bg-amber-50 text-amber-700">{p.source}</span>}
            {p.unit && <span className="px-1.5 rounded bg-slate-100 text-slate-600">{p.unit}</span>}
            {p.difficulty && <span className="px-1.5 rounded bg-purple-50 text-purple-600">{difficultyLabelOf(p.difficulty)}</span>}
            {hiddenFromStudents(p.sourceType) && <span className="px-1.5 rounded bg-gray-800 text-white">학생 앱 비공개</span>}
          </div>
          <div className="text-xs text-gray-700 line-clamp-3">
            <MathText text={p.problemLatex} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1">
              정답
              <input
                value={row.answer}
                onChange={(e) => onUpdate(index, { answer: e.target.value })}
                aria-label={`${index + 1}번 정답`}
                className={`w-20 border rounded px-1.5 py-0.5 ${row.answer.trim() ? "border-gray-300" : "border-red-400 bg-red-50"}`}
              />
            </label>
            {shown && shown !== row.answer.trim() && <span className="text-emerald-700">→ {shown}</span>}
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
            <span className="ml-auto flex gap-2">
              <button onClick={() => onSimilar(index, "add")} className="text-emerald-700 hover:underline" title="비슷한 문제를 바로 뒤에 하나 더 담아요(이 문제의 AI 변형이 있으면 그것부터)">
                비슷한 문제 +1
              </button>
              <button onClick={() => onSimilar(index, "swap")} className="text-emerald-700 hover:underline" title="이 문제를 비슷한 다른 문제로 바꿔요">
                바꾸기
              </button>
              <button
                disabled
                className="text-gray-300 cursor-not-allowed"
                title="AI로 숫자·구조를 바꾼 변형 문제 만들기 — 다음 단계에서 추가돼요"
              >
                AI 변형
              </button>
              <button onClick={() => onRemove(index)} className="text-red-500 hover:underline">
                빼기
              </button>
            </span>
          </div>
        </div>
      </div>
    </li>
  );
}

// 자동 만들기: 조건만 정하면 문제를 골라 담는다
function AutoPick({
  excludeIds,
  defaultGrade,
  onPicked,
}: {
  excludeIds: string[];
  defaultGrade: string;
  onPicked: (list: Problem[], note: string) => void;
}) {
  const [type, setType] = useState("");
  const [sourceType, setSourceType] = useState("");
  const [count, setCount] = useState(10);
  const [useRatio, setUseRatio] = useState(false);
  const [ratio, setRatio] = useState<Record<Difficulty, number>>({ 하: 2, 중하: 2, 중: 4, 상: 2, 최상: 0 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function run() {
    setErr("");
    setBusy(true);
    try {
      const res = await fetch("/api/math-problems/auto-pick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: type || undefined,
          grade: defaultGrade || undefined,
          sourceType: sourceType || undefined,
          count: useRatio ? 0 : count,
          ratio: useRatio ? ratio : undefined,
          excludeIds,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "자동으로 담지 못했어요.");
      const short = Object.entries(d.shortage ?? {})
        .map(([k, n]) => (k === "전체" ? `${n}문제` : `${k} ${n}문제`))
        .join(", ");
      if (d.problems.length === 0) {
        setErr("조건에 맞는 문제가 없어요. 조건을 넓혀 보세요.");
        return;
      }
      onPicked(d.problems, short ? `조건에 맞는 문제가 모자라 ${short}가 비어요.` : "");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "오류");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 space-y-3">
      <h3 className="font-semibold text-gray-800">자동 만들기</h3>
      <div className="flex flex-wrap gap-2 items-center">
        <MathTypePicker value={type} onChange={setType} mode="filter" compact />
        <select
          aria-label="출처 종류"
          value={sourceType}
          onChange={(e) => setSourceType(e.target.value)}
          className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs"
        >
          <option value="">출처 종류 전체</option>
          {SOURCE_TYPES.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-3 items-center text-sm">
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={!useRatio} onChange={() => setUseRatio(false)} />
          문항 수
          <input
            type="number"
            min={1}
            max={100}
            value={count}
            disabled={useRatio}
            onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
            aria-label="문항 수"
            className="w-16 border border-gray-300 rounded px-2 py-1 text-sm disabled:opacity-40"
          />
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={useRatio} onChange={() => setUseRatio(true)} />
          난이도별
        </label>
        {useRatio &&
          DIFFICULTIES.map((d) => (
            <label key={d} className="flex items-center gap-1 text-xs">
              {d}
              <input
                type="number"
                min={0}
                max={100}
                value={ratio[d]}
                onChange={(e) => setRatio((r) => ({ ...r, [d]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))}
                aria-label={`난이도 ${d} 문항 수`}
                className="w-12 border border-gray-300 rounded px-1.5 py-1"
              />
            </label>
          ))}
      </div>
      <p className="text-xs text-gray-500">
        {defaultGrade ? `${defaultGrade} 문제 중에서 ` : ""}이미 담은 문제·같은 문제는 빼고 골라요. 난이도별은 쉬운 문제부터 차례로 담겨요.
      </p>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button
        onClick={run}
        disabled={busy}
        className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
      >
        {busy ? "고르는 중..." : "자동으로 담기"}
      </button>
    </div>
  );
}

// AI 변형 문제 안내: 변형은 문제은행에서 만들고, 여기서는 "비슷한 문제 +1"로 담는다
function AiVariantSlot() {
  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-4 text-sm text-gray-600">
      <span className="font-semibold text-violet-900">AI 변형 문제</span> · 문제은행에서 문제의{" "}
      <Link href="/math-bank" className="text-violet-700 underline">
        AI 변형
      </Link>
      으로 만들어 저장해 두면, 오른쪽 <b>비슷한 문제 +1</b>이 그 변형부터 담아요.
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
        <ul className="divide-y divide-gray-100 max-h-[70vh] overflow-y-auto">
          {list.map((p) => {
            const added = inSheet.has(p.id);
            return (
              <li key={p.id} className="flex items-start">
                <span className="pl-2 pt-2.5">
                  <FavoriteStar on={fav.ids.has(p.id)} onToggle={() => fav.toggle(p.id)} />
                </span>
                <button
                  onClick={() => onAdd(p)}
                  disabled={added}
                  className="flex-1 min-w-0 text-left p-3 pl-2 hover:bg-emerald-50 disabled:bg-gray-50 disabled:opacity-60 space-y-1"
                >
                  <div className="flex flex-wrap gap-1 text-[11px] items-center">
                    {p.source && <span className="px-1.5 rounded bg-amber-50 text-amber-700">{p.source}</span>}
                    {p.unit && <span className="px-1.5 rounded bg-slate-100 text-slate-600">{p.unit}</span>}
                    {p.difficulty && <span className="px-1.5 rounded bg-purple-50 text-purple-600">{difficultyLabelOf(p.difficulty)}</span>}
                    <span className={`ml-auto font-medium ${added ? "text-gray-400" : "text-emerald-700"}`}>{added ? "담음" : "+ 담기"}</span>
                  </div>
                  <div className="text-xs text-gray-700 line-clamp-3">
                    <MathText text={p.problemLatex} />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
