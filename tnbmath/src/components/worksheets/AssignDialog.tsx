"use client";

// 학습지 출제하기: 학년/반으로 묶인 학생 목록(왼쪽)에서 ⊕로 더하고, 선택된 학생(오른쪽)에서 ⊖로 뺀다.
// 이미 낸 학습지면 지금 받은 학생이 오른쪽에 들어 있다. 이미 제출한 학생을 빼면 한 번 더 묻는다.
import { useEffect, useMemo, useState } from "react";

interface Student {
  id: string;
  name: string;
  grade: string;
  classIds: string[];
}
interface ClassInfo {
  id: string;
  name: string;
  grade: string;
}
interface Data {
  classes: ClassInfo[];
  students: Student[];
  assigned: string[];
  submitted: string[];
  dueAt: string | null;
}
interface Group {
  key: string;
  label: string;
  students: Student[];
}

// datetime-local 입력 칸 값(이 컴퓨터 시각)
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AssignDialog({
  worksheet,
  onClose,
  onDone,
}: {
  worksheet: { id: string; title: string };
  onClose: () => void;
  onDone: (assignees: string[], message: string) => void;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"grade" | "class">("grade");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [due, setDue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/worksheets/${worksheet.id}/assignees`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "학생 목록을 불러오지 못했어요.");
        return d as Data;
      })
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setPicked(d.assigned);
        setDue(toLocalInput(d.dueAt));
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "오류"));
    return () => {
      cancelled = true;
    };
  }, [worksheet.id]);

  const byId = useMemo(() => new Map((data?.students ?? []).map((s) => [s.id, s])), [data]);
  const pickedSet = useMemo(() => new Set(picked), [picked]);

  // 왼쪽 묶음: 학년(학생 학년) 또는 반
  const groups: Group[] = useMemo(() => {
    if (!data) return [];
    const q = query.trim();
    const match = (s: Student) => !q || s.name.includes(q);
    if (mode === "grade") {
      const m = new Map<string, Student[]>();
      for (const s of data.students) if (match(s)) m.set(s.grade || "학년 없음", [...(m.get(s.grade || "학년 없음") ?? []), s]);
      return [...m]
        .sort(([a], [b]) => a.localeCompare(b, "ko"))
        .map(([g, list]) => ({ key: `g:${g}`, label: g, students: list }));
    }
    return data.classes
      .map((c) => ({ key: `c:${c.id}`, label: c.name, students: data.students.filter((s) => s.classIds.includes(c.id) && match(s)) }))
      .filter((g) => g.students.length);
  }, [data, mode, query]);

  // 오른쪽: 선택된 학생을 학년별로
  const pickedGroups = useMemo(() => {
    const m = new Map<string, Student[]>();
    for (const id of picked) {
      const s = byId.get(id);
      if (s) m.set(s.grade || "학년 없음", [...(m.get(s.grade || "학년 없음") ?? []), s]);
    }
    return [...m].sort(([a], [b]) => a.localeCompare(b, "ko"));
  }, [picked, byId]);

  const add = (ids: string[]) => setPicked((p) => [...p, ...ids.filter((id) => !p.includes(id))]);
  const remove = (ids: string[]) => setPicked((p) => p.filter((id) => !ids.includes(id)));
  const toggleOpen = (key: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  // 검색 중이면 묶음을 다 펼쳐 보인다
  const isOpen = (key: string) => !!query.trim() || open.has(key);

  async function save() {
    if (!data) return;
    const removedSubmitted = data.submitted.filter((id) => data.assigned.includes(id) && !pickedSet.has(id));
    if (removedSubmitted.length) {
      const names = removedSubmitted.map((id) => byId.get(id)?.name ?? "").join(", ");
      if (!confirm(`${names} 학생은 이미 제출했어요. 빼면 점수와 답도 지워져요. 그래도 뺄까요?`)) return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/worksheets/${worksheet.id}/assignees`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentIds: picked, dueAt: due ? new Date(due).toISOString() : null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "출제하지 못했어요.");
      const parts = [d.added ? `${d.added}명에게 냈어요` : "", d.removed ? `${d.removed}명을 뺐어요` : ""].filter(Boolean);
      onDone(d.assignees ?? [], `'${worksheet.title}' ${parts.length ? parts.join(", ") : "바뀐 학생이 없어요"}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류");
    } finally {
      setSaving(false);
    }
  }

  const plus = "w-6 h-6 rounded-full bg-emerald-700 text-white text-base leading-none flex items-center justify-center hover:bg-emerald-800 shrink-0";
  const minus = "w-6 h-6 rounded-full bg-gray-800 text-white text-base leading-none flex items-center justify-center hover:bg-black shrink-0";

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => !saving && onClose()}>
      <div
        role="dialog"
        aria-label="학습지 출제하기"
        className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center gap-3 px-6 py-4 border-b border-gray-100">
          <h3 className="text-lg font-bold text-gray-900">학습지 출제하기</h3>
          <span className="text-sm text-gray-500 truncate">{worksheet.title}</span>
          <button onClick={onClose} disabled={saving} className="ml-auto text-2xl leading-none text-gray-500 hover:text-gray-900" aria-label="닫기">
            ×
          </button>
        </header>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-2 rounded-lg border border-gray-200 p-1 text-sm" role="tablist">
            {(["grade", "class"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`py-2 rounded-md ${mode === m ? "bg-gray-100 font-semibold text-gray-900" : "text-gray-500"}`}
              >
                {m === "grade" ? "학년" : "반"}
              </button>
            ))}
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          {!data && !error && <p className="text-sm text-gray-400">학생 목록을 불러오는 중…</p>}

          {data && (
            <div className="grid md:grid-cols-2 gap-4">
              {/* 왼쪽: 고를 학생 */}
              <div className="border border-gray-200 rounded-lg flex flex-col min-h-[18rem] max-h-[26rem]">
                <div className="p-2 border-b border-gray-200">
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="🔍 학생 이름 검색"
                    aria-label="학생 이름 검색"
                    className="w-full px-2 py-1.5 text-sm outline-none"
                  />
                </div>
                <ul className="overflow-y-auto flex-1" data-testid="assign-pool">
                  {groups.length === 0 && (
                    <li className="p-4 text-sm text-gray-400">{data.students.length ? "찾는 학생이 없어요." : "반에 등록된 학생이 없어요. 먼저 반에 학생을 넣어 주세요."}</li>
                  )}
                  {groups.map((g) => {
                    const left = g.students.filter((s) => !pickedSet.has(s.id));
                    return (
                      <li key={g.key}>
                        <div className="flex items-center gap-2 px-3 py-2.5 bg-gray-50 border-b border-gray-100">
                          <button onClick={() => toggleOpen(g.key)} className="flex items-center gap-2 text-sm font-medium text-gray-800 flex-1 text-left" aria-expanded={isOpen(g.key)}>
                            <span className="text-gray-400 text-xs">{isOpen(g.key) ? "▼" : "▶"}</span>
                            {g.label}
                            <span className="text-gray-500 font-normal">{g.students.length}명</span>
                          </button>
                          <button onClick={() => add(left.map((s) => s.id))} disabled={!left.length} className={`${plus} disabled:opacity-30`} aria-label={`${g.label} 모두 더하기`}>
                            +
                          </button>
                        </div>
                        {isOpen(g.key) && (
                          <ul>
                            {g.students.map((s) => (
                              <li key={s.id} className="flex items-center gap-2 pl-9 pr-3 py-2.5 border-b border-gray-100 text-sm">
                                <span className={pickedSet.has(s.id) ? "text-gray-400" : "text-gray-800"}>{s.name}</span>
                                {mode === "class" && s.grade && <span className="text-xs text-gray-400">{s.grade}</span>}
                                {pickedSet.has(s.id) ? (
                                  <span className="ml-auto text-xs text-gray-400">선택됨</span>
                                ) : (
                                  <button onClick={() => add([s.id])} className={`${plus} ml-auto`} aria-label={`${s.name} 더하기`}>
                                    +
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* 오른쪽: 선택된 학생 */}
              <div className="border border-gray-200 rounded-lg flex flex-col min-h-[18rem] max-h-[26rem]">
                <div className="px-3 py-2.5 border-b border-gray-200 text-sm font-semibold text-gray-800">
                  선택된 학생 <span className="text-gray-500 font-normal">{picked.length}명</span>
                  {picked.length > 0 && (
                    <button onClick={() => setPicked([])} className="float-right text-xs font-normal text-gray-500 hover:underline">
                      모두 빼기
                    </button>
                  )}
                </div>
                <ul className="overflow-y-auto flex-1" data-testid="assign-picked">
                  {pickedGroups.length === 0 && <li className="p-4 text-sm text-gray-400">왼쪽에서 + 를 눌러 학생을 더하세요.</li>}
                  {pickedGroups.map(([grade, list]) => (
                    <li key={grade}>
                      <div className="flex items-center gap-2 px-3 py-2.5 bg-gray-50 border-b border-gray-100 text-sm font-medium text-gray-800">
                        {grade} <span className="text-gray-500 font-normal">{list.length}명</span>
                        <button onClick={() => remove(list.map((s) => s.id))} className={`${minus} ml-auto`} aria-label={`${grade} 모두 빼기`}>
                          −
                        </button>
                      </div>
                      <ul>
                        {list.map((s) => (
                          <li key={s.id} className="flex items-center gap-2 pl-9 pr-3 py-2.5 border-b border-gray-100 text-sm">
                            <span className="text-gray-800">{s.name}</span>
                            {data.submitted.includes(s.id) && <span className="text-xs rounded bg-emerald-50 text-emerald-700 px-1">제출함</span>}
                            {!data.assigned.includes(s.id) && <span className="text-xs rounded bg-amber-50 text-amber-700 px-1">새로</span>}
                            <button onClick={() => remove([s.id])} className={`${minus} ml-auto`} aria-label={`${s.name} 빼기`}>
                              −
                            </button>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-3 px-6 py-4 border-t border-gray-100">
          <label className="flex items-center gap-2 text-sm text-gray-600">
            마감
            <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm" />
          </label>
          <button
            onClick={save}
            disabled={!data || saving}
            className="ml-auto px-8 py-3 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-50"
          >
            {saving ? "저장 중…" : "선택 완료"}
          </button>
        </footer>
      </div>
    </div>
  );
}
