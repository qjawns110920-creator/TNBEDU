"use client";

// 학습지 만들기 1단계: 범위(초·중·고 → 과정 → 단원 → 영역 → 유형 체크)와 조건(문제 수·난이도·형식·출처·반)을 고르면
// 고른 유형마다 고르게 문제를 뽑아 2단계(다듬기)로 넘긴다.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMathTypes } from "@/components/math/MathTypePicker";
import { runAutoType } from "@/lib/auto-type-client";
import type { MathTypeCourse, MathTypeUnit } from "@/lib/math-types";
import { DIFFICULTIES, type Difficulty } from "@/lib/difficulty";
import {
  FORMAT_LABEL,
  PLAN_MAX,
  PLAN_QUICK_COUNTS,
  SOURCE_LABEL,
  type PlanFormat,
  type PlanSource,
} from "@/lib/worksheet-plan";

type Level = "초" | "중" | "고";
const LEVEL_OF: Record<string, Level> = { 초등부: "초", 중등부: "중", 고등부: "고" };

export interface PlannedProblem {
  id: string;
  [k: string]: unknown;
}

interface Area {
  key: string; // 단원코드 + 영역 이름
  name: string;
  codes: string[];
}

function areasOf(unit: MathTypeUnit): Area[] {
  const map = new Map<string, Area>();
  for (const t of unit.types) {
    const key = `${unit.code}|${t.area}`;
    const a = map.get(key) ?? { key, name: t.area, codes: [] };
    a.codes.push(t.code);
    map.set(key, a);
  }
  return [...map.values()];
}

// 세 가지 상태 체크(전부·일부·없음)
function TriCheck({ codes, selected, onChange, label }: { codes: string[]; selected: Set<string>; onChange: (on: boolean) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const n = codes.filter((c) => selected.has(c)).length;
  const all = codes.length > 0 && n === codes.length;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = n > 0 && !all;
  }, [n, all]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={all}
      onChange={() => onChange(!all)}
      aria-label={`${label} 고르기`}
      className="w-4 h-4 accent-emerald-700 shrink-0"
    />
  );
}

export default function WorksheetPlanner({
  sheetIds,
  hasRows,
  onPicked,
  onSkip,
}: {
  sheetIds: string[]; // 이미 담은 문제(빼고 고른다)
  hasRows: boolean;
  onPicked: (problems: PlannedProblem[], note: string, mode: "replace" | "append", grade: string | null) => void;
  onSkip: () => void;
}) {
  const [typesVersion, setTypesVersion] = useState(0);
  const types = useMathTypes(true, typesVersion);
  const [autoTyping, setAutoTyping] = useState<string | null>(null); // 진행 문구
  const [autoTypeBusy, setAutoTypeBusy] = useState(false);
  async function autoType() {
    if (!types?.untyped) return;
    if (!confirm(`유형이 비어 있는 문제 ${types.untyped}개에 AI가 유형을 골라 붙여요.\n(AI 사용료가 조금 들어요. 틀린 유형은 문제은행 '고치기'에서 바꿀 수 있어요.)`)) return;
    setAutoTyping("AI가 유형을 고르는 중...");
    setAutoTypeBusy(true);
    try {
      const r = await runAutoType({ onProgress: (done, left) => setAutoTyping(`유형을 붙이는 중... ${done}개 완료, ${left}개 남음`) });
      setAutoTyping(`${r.updated}개에 유형을 붙였어요.${r.failed ? ` ${r.failed}개는 맞는 유형을 못 찾았어요(문제은행에서 직접 골라 주세요).` : ""}`);
    } catch (e) {
      setAutoTyping(e instanceof Error ? e.message : "유형 붙이기에 실패했어요.");
    } finally {
      setAutoTypeBusy(false);
      setTypesVersion((v) => v + 1);
    }
  }
  const counts = types?.counts ?? {};
  const [level, setLevel] = useState<Level>("고");
  const [courseCode, setCourseCode] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [onlyWithProblems, setOnlyWithProblems] = useState(true);

  const [count, setCount] = useState(20);
  const [diffs, setDiffs] = useState<Set<Difficulty>>(new Set());
  const [format, setFormat] = useState<PlanFormat>("all");
  const [source, setSource] = useState<PlanSource>("all");
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/classes")
      .then((r) => (r.ok ? r.json() : { classes: [] }))
      .then((d) => setClasses(d.classes ?? []))
      .catch(() => {});
  }, []);

  const courses = useMemo(() => (types?.courses ?? []).filter((c) => LEVEL_OF[c.level] === level), [types, level]);
  const course: MathTypeCourse | undefined = courses.find((c) => c.code === courseCode) ?? courses[0];
  const allCodes = useMemo(() => new Map((types?.courses ?? []).flatMap((c) => c.units.flatMap((u) => u.types.map((t) => [t.code, c] as const)))), [types]);
  const sum = (codes: string[]) => codes.reduce((s, c) => s + (counts[c] ?? 0), 0);
  // 보이는 유형만(체크 상태도 보이는 것 기준: "문제 있는 유형만 보기"일 때 빈 유형은 셈에서 뺀다)
  const vis = (codes: string[]) => (onlyWithProblems ? codes.filter((c) => (counts[c] ?? 0) > 0) : codes);

  const selectedCodes = [...selected];
  const available = sum(selectedCodes);
  const selectedCourses = [...new Set(selectedCodes.map((c) => allCodes.get(c)?.name).filter(Boolean))];

  function setCodes(codes: string[], on: boolean) {
    setSelected((prev) => {
      const n = new Set(prev);
      for (const c of codes) {
        if (on) n.add(c);
        else n.delete(c);
      }
      return n;
    });
  }
  function toggleOpen(key: string) {
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  }
  function toggleDiff(d: Difficulty) {
    setDiffs((prev) => {
      const n = new Set(prev);
      if (n.has(d)) n.delete(d);
      else n.add(d);
      return n;
    });
  }

  async function run(mode: "replace" | "append") {
    setErr("");
    if (selected.size === 0) return setErr("왼쪽에서 단원이나 유형을 하나 이상 골라 주세요.");
    setBusy(true);
    try {
      const res = await fetch("/api/math-problems/plan-pick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          typeCodes: selectedCodes,
          count,
          difficulties: [...diffs],
          format,
          source,
          excludeClassId: classId || undefined,
          excludeIds: mode === "append" ? sheetIds : [],
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "문제를 고르지 못했어요.");
      if (!d.problems?.length)
        throw new Error(`조건에 맞는 문제가 없어요.${d.funnel ? ` (${d.funnel})` : ""} 0개가 된 조건을 넓히거나 유형을 더 골라 보세요.`);
      const notes = [`${Object.keys(d.perType ?? {}).length}개 유형에서 ${d.problems.length}문제를 골랐어요.`];
      if (d.shortage?.["전체"]) {
        const loosen = [diffs.size ? "난이도" : "", format !== "all" ? "문제 형식" : "", source !== "all" ? "출처" : ""].filter(Boolean);
        notes.push(
          `조건에 맞는 문제가 ${d.shortage["전체"]}개 모자랐어요${d.funnel ? ` (${d.funnel})` : ""}${loosen.length ? ` — ${loosen.join("·")} 조건을 넓히거나` : " —"} 유형을 더 골라 보세요.`
        );
      }
      if (d.excludedByClass) notes.push(`고른 반이 이미 받은 문제 ${d.excludedByClass}개는 뺐어요.`);
      const grades = [...new Set(selectedCodes.map((c) => allCodes.get(c)?.grade).filter(Boolean))];
      onPicked(d.problems, notes.join(" "), mode, grades.length === 1 ? (grades[0] as string) : null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "오류가 발생했어요.");
    } finally {
      setBusy(false);
    }
  }

  const chip = (on: boolean) =>
    `px-3 py-1.5 text-sm rounded-lg border whitespace-nowrap ${
      on ? "border-emerald-600 bg-emerald-50 text-emerald-800 font-semibold" : "border-gray-200 text-gray-600 hover:bg-gray-50"
    }`;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 grid lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* 왼쪽: 범위 */}
      <div className="min-w-0 border-b lg:border-b-0 lg:border-r border-gray-100">
        <div className="p-3 md:p-4 border-b border-gray-100 space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <div className="flex gap-1 shrink-0" role="group" aria-label="학교급">
              {(["초", "중", "고"] as Level[]).map((l) => (
                <button
                  key={l}
                  onClick={() => {
                    setLevel(l);
                    setCourseCode("");
                  }}
                  aria-pressed={level === l}
                  className={chip(level === l)}
                >
                  {l}
                </button>
              ))}
            </div>
            <span className="w-px h-6 bg-gray-200 shrink-0" />
            <div className="flex gap-1" role="group" aria-label="과정">
              {courses.map((c) => {
                const n = c.units.flatMap((u) => u.types).filter((t) => selected.has(t.code)).length;
                const have = sum(c.units.flatMap((u) => u.types.map((t) => t.code)));
                return (
                  <button key={c.code} onClick={() => setCourseCode(c.code)} aria-pressed={course?.code === c.code} className={`${chip(course?.code === c.code)} rounded-full`}>
                    {c.name}
                    <span className={`ml-1 text-xs ${have ? "text-gray-500" : "text-gray-300"}`}>{have}</span>
                    {n > 0 && <span className="ml-1 text-xs text-emerald-700">✓{n}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-gray-500">
            <input type="checkbox" checked={onlyWithProblems} onChange={(e) => setOnlyWithProblems(e.target.checked)} className="accent-emerald-700" />
            문제은행에 문제가 있는 유형만 보기
          </label>
          {types?.untyped ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="untyped-note">
              <span>유형이 비어 있는 문제 {types.untyped}개는 여기서 고를 수 없어요.</span>
              <button
                onClick={autoType}
                disabled={autoTypeBusy}
                className="rounded-md bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                AI로 유형 붙이기
              </button>
            </div>
          ) : null}
          {autoTyping && <p className="text-xs text-gray-600" data-testid="auto-type-status">{autoTyping}</p>}
        </div>

        <div className="p-2 md:p-3 max-h-[62vh] overflow-y-auto text-sm" data-testid="type-tree">
          {!types ? (
            <p className="p-6 text-center text-gray-400">유형코드표를 불러오는 중...</p>
          ) : !course ? (
            <p className="p-6 text-center text-gray-400">과정이 없어요.</p>
          ) : onlyWithProblems && sum(course.units.flatMap((u) => u.types.map((t) => t.code))) === 0 ? (
            <div className="p-6 text-center text-sm text-gray-500 space-y-1" data-testid="empty-course">
              <p className="font-medium text-gray-700">{course.name}에는 유형이 붙은 문제가 아직 없어요.</p>
              <p>문제은행에 이 과정 문제를 올리고 유형을 붙이면 여기에 나와요. 숫자가 있는 다른 과정을 골라 보세요.</p>
            </div>
          ) : (
            <TreeRow
              depth={0}
              label={course.title || course.name}
              codes={vis(course.units.flatMap((u) => u.types.map((t) => t.code)))}
              count={sum(course.units.flatMap((u) => u.types.map((t) => t.code)))}
              selected={selected}
              open
              onSet={setCodes}
            >
              {course.units.map((u) => {
                const uCodes = u.types.map((t) => t.code);
                const uCount = sum(uCodes);
                if (onlyWithProblems && uCount === 0) return null;
                return (
                  <TreeRow
                    key={u.code}
                    depth={1}
                    label={`${u.no}. ${u.name}`}
                    codes={vis(uCodes)}
                    count={uCount}
                    selected={selected}
                    open={open.has(u.code)}
                    onToggle={() => toggleOpen(u.code)}
                    onSet={setCodes}
                  >
                    {areasOf(u).map((a) => {
                      const aCount = sum(a.codes);
                      if (onlyWithProblems && aCount === 0) return null;
                      return (
                        <TreeRow
                          key={a.key}
                          depth={2}
                          label={a.name}
                          codes={vis(a.codes)}
                          count={aCount}
                          selected={selected}
                          open={open.has(a.key)}
                          onToggle={() => toggleOpen(a.key)}
                          onSet={setCodes}
                        >
                          {u.types
                            .filter((t) => t.area === a.name)
                            .map((t) => {
                              const n = counts[t.code] ?? 0;
                              if (onlyWithProblems && n === 0) return null;
                              return (
                                <TreeRow key={t.code} depth={3} label={t.name} codes={[t.code]} count={n} selected={selected} onSet={setCodes} leaf />
                              );
                            })}
                        </TreeRow>
                      );
                    })}
                  </TreeRow>
                );
              })}
            </TreeRow>
          )}
        </div>
      </div>

      {/* 오른쪽: 조건 */}
      <div className="flex flex-col min-w-0">
        <div className="p-4 space-y-5 flex-1">
          <section>
            <h4 className="text-sm font-bold text-gray-800">
              문제 수 <span className="text-xs font-normal text-gray-400">최대 {PLAN_MAX}문제</span>
            </h4>
            <div className="mt-2 flex gap-1.5">
              {PLAN_QUICK_COUNTS.map((n) => (
                <button key={n} onClick={() => setCount(n)} aria-pressed={count === n} className={`${chip(count === n)} flex-1`}>
                  {n}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={PLAN_MAX}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(PLAN_MAX, Math.floor(Number(e.target.value) || 1))))}
                aria-label="문제 수 직접 입력"
                className="w-16 border border-gray-300 rounded-lg px-2 text-sm text-center"
              />
            </div>
            <input
              type="range"
              min={1}
              max={PLAN_MAX}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              aria-label="문제 수 밀어서 정하기"
              className="mt-3 w-full accent-emerald-700"
            />
          </section>

          <section>
            <h4 className="text-sm font-bold text-gray-800">
              난이도 <span className="text-xs font-normal text-gray-400">여러 개 고르면 고르게 섞어요</span>
            </h4>
            <div className="mt-2 grid grid-cols-6 gap-1.5">
              <button onClick={() => setDiffs(new Set())} aria-pressed={diffs.size === 0} className={chip(diffs.size === 0)}>
                전체
              </button>
              {DIFFICULTIES.map((d) => (
                <button key={d} onClick={() => toggleDiff(d)} aria-pressed={diffs.has(d)} className={`${chip(diffs.has(d))} px-1`}>
                  {d}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h4 className="text-sm font-bold text-gray-800">문제 형식</h4>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {(Object.keys(FORMAT_LABEL) as PlanFormat[]).map((f) => (
                <button key={f} onClick={() => setFormat(f)} aria-pressed={format === f} className={chip(format === f)}>
                  {FORMAT_LABEL[f]}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-gray-400">①~⑤ 선지가 있으면 객관식으로 봐요.</p>
          </section>

          <section>
            <h4 className="text-sm font-bold text-gray-800">출처</h4>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {(Object.keys(SOURCE_LABEL) as PlanSource[]).map((s) => (
                <button key={s} onClick={() => setSource(s)} aria-pressed={source === s} className={chip(source === s)}>
                  {SOURCE_LABEL[s]}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h4 className="text-sm font-bold text-gray-800">이미 낸 문제 빼기</h4>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              aria-label="이미 숙제로 받은 문제를 뺄 반"
              className="mt-2 w-full border border-gray-300 rounded-lg px-2 py-2 text-sm"
            >
              <option value="">빼지 않음</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} 반이 숙제로 받은 문제 빼기
                </option>
              ))}
            </select>
          </section>
        </div>

        <div className="border-t border-gray-100 bg-gray-50 p-4 space-y-3 rounded-b-xl lg:rounded-bl-none">
          <p className="text-center font-semibold text-gray-800" data-testid="plan-summary">
            학습지 문제 수 <span className="text-emerald-700">{count}</span>개 <span className="text-gray-300 mx-1">|</span> 유형{" "}
            <span className="text-emerald-700">{selected.size}</span>개
          </p>
          <p className="text-center text-xs text-gray-500">
            {selected.size === 0
              ? "왼쪽에서 단원이나 유형을 체크하세요."
              : `고른 유형의 문제 ${available}개 중에서 골라요${selectedCourses.length > 1 ? ` (${selectedCourses.join(", ")})` : ""}.`}
          </p>
          {selected.size > 0 && available === 0 ? (
            <p className="text-sm text-red-600" data-testid="no-problem">
              고른 유형에는 문제은행 문제가 하나도 없어요. 오른쪽에 숫자(문제 수)가 있는 유형을 골라 주세요.
            </p>
          ) : (
            err && <p className="text-sm text-red-600">{err}</p>
          )}
          {hasRows ? (
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => run("append")} disabled={busy || (selected.size > 0 && available === 0)} className="px-3 py-2.5 text-sm font-medium rounded-lg border border-emerald-700 text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">
                담은 문제 뒤에 더하기
              </button>
              <button onClick={() => run("replace")} disabled={busy || (selected.size > 0 && available === 0)} className="px-3 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50">
                {busy ? "고르는 중..." : "새로 담기 →"}
              </button>
            </div>
          ) : (
            <button onClick={() => run("replace")} disabled={busy || (selected.size > 0 && available === 0)} className="w-full px-4 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50">
              {busy ? "고르는 중..." : "다음 단계 →"}
            </button>
          )}
          <button onClick={onSkip} className="w-full text-xs text-gray-500 hover:text-gray-800">
            {hasRows ? "고르지 않고 다듬기 화면으로 돌아가기" : "조건 없이 문제를 직접 고를래요"}
          </button>
        </div>
      </div>
    </div>
  );
}

function TreeRow({
  depth,
  label,
  codes,
  count,
  selected,
  open,
  onToggle,
  onSet,
  leaf,
  children,
}: {
  depth: number;
  label: string;
  codes: string[];
  count: number;
  selected: Set<string>;
  open?: boolean;
  onToggle?: () => void;
  onSet: (codes: string[], on: boolean) => void;
  leaf?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <div
        className={`flex items-center gap-2 py-1.5 pr-2 rounded-lg hover:bg-gray-50 ${depth === 0 ? "bg-gray-50 font-semibold" : ""}`}
        style={{ paddingLeft: depth * 20 + 4 }}
      >
        {leaf || depth === 0 ? (
          <span className="w-5 shrink-0" />
        ) : (
          <button onClick={onToggle} aria-label={`${label} ${open ? "접기" : "펼치기"}`} aria-expanded={open} className="w-5 h-5 text-gray-400 hover:text-gray-700 shrink-0 text-xs">
            {open ? "▼" : "▶"}
          </button>
        )}
        <TriCheck codes={codes} selected={selected} onChange={(on) => onSet(codes, on)} label={label} />
        <span className={`min-w-0 flex-1 ${leaf ? "text-gray-700" : "text-gray-800"}`}>{label}</span>
        <span className={`text-xs shrink-0 ${count ? "text-gray-500" : "text-gray-300"}`}>{count}문제</span>
      </div>
      {open && children}
    </div>
  );
}
