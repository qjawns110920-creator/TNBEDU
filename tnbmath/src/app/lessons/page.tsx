"use client";

// 수업 → 학생별 학습: 왼쪽 학생 목록(학년/반), 오른쪽 그 학생에게 나간 학습지·점수(채점 버튼 → 터치 채점)와 유형분석.
// 교재 탭: 학생에게 준 교재를 쪽마다 채점(components/lessons/BookPanel).
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import GradePanel from "@/components/lessons/GradePanel";
import TypeAnalysis from "@/components/lessons/TypeAnalysis";
import ClinicPanel from "@/components/lessons/ClinicPanel";
import BookPanel from "@/components/lessons/BookPanel";
import { gradeLabel } from "@/lib/teacher-marks";
import { shortDate } from "@/lib/worksheet-summary";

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
interface Row {
  id: string;
  title: string;
  className: string;
  assignedAt: string;
  dueAt: string | null;
  worksheet: { id: string; title: string; grade: string | null; category: string | null; itemCount: number; summary: string };
  submission: { status: string; score: number; totalPoints: number; itemCount: number; marked: number; review: number } | null;
}

export default function LessonsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-400">불러오는 중…</p>}>
      <Lessons />
    </Suspense>
  );
}

function Lessons() {
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get("student");
  const tabParam = params.get("tab");
  const tab = tabParam === "types" || tabParam === "clinic" || tabParam === "book" ? tabParam : "sheets";

  const [roster, setRoster] = useState<{ classes: ClassInfo[]; students: Student[] } | null>(null);
  const [mode, setMode] = useState<"grade" | "class">("grade");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState<{ studentId: string; rows: Row[] } | null>(null);
  const [sheetQuery, setSheetQuery] = useState("");
  const [grading, setGrading] = useState<Row | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/teacher/roster")
      .then((r) => r.json())
      .then((d) => setRoster({ classes: d.classes ?? [], students: d.students ?? [] }))
      .catch(() => setError("학생 목록을 불러오지 못했어요."));
  }, []);

  const loadRows = useCallback(() => {
    if (!selected) return;
    fetch(`/api/teacher/students/${selected}/assignments`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "학습지를 불러오지 못했어요.");
        setLoaded({ studentId: selected, rows: d.assignments });
      })
      .catch((e) => setError(e instanceof Error ? e.message : "오류"));
  }, [selected]);
  useEffect(() => {
    loadRows();
  }, [loadRows]);
  // 다른 학생을 고르면 새 목록이 올 때까지 '불러오는 중'
  const rows = loaded && loaded.studentId === selected ? loaded.rows : null;

  const groups = useMemo(() => {
    if (!roster) return [];
    const q = query.trim();
    const match = (s: Student) => !q || s.name.includes(q);
    if (mode === "grade") {
      const m = new Map<string, Student[]>();
      for (const s of roster.students) if (match(s)) m.set(s.grade || "학년 없음", [...(m.get(s.grade || "학년 없음") ?? []), s]);
      return [...m].sort(([a], [b]) => a.localeCompare(b, "ko")).map(([g, list]) => ({ key: `g:${g}`, label: g, students: list }));
    }
    return roster.classes
      .map((c) => ({ key: `c:${c.id}`, label: c.name, students: roster.students.filter((s) => s.classIds.includes(c.id) && match(s)) }))
      .filter((g) => g.students.length);
  }, [roster, mode, query]);

  // 고른 학생이 있는 묶음은 처음에 펼쳐 둔다
  const student = roster?.students.find((s) => s.id === selected) ?? null;
  const isOpen = (key: string, list: Student[]) => !!query.trim() || open.has(key) || (!!selected && list.some((s) => s.id === selected) && !open.has(`closed:${key}`));
  const toggle = (key: string, list: Student[]) =>
    setOpen((o) => {
      const n = new Set(o);
      if (isOpen(key, list)) {
        n.delete(key);
        n.add(`closed:${key}`);
      } else {
        n.add(key);
        n.delete(`closed:${key}`);
      }
      return n;
    });
  const allOpen = groups.length > 0 && groups.every((g) => isOpen(g.key, g.students));

  const go = (studentId: string, t = tab) => router.replace(`/lessons?student=${studentId}${t !== "sheets" ? `&tab=${t}` : ""}`, { scroll: false });
  const shown = (rows ?? []).filter((r) => !sheetQuery.trim() || r.title.includes(sheetQuery.trim()));

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-4">
        <h2 className="text-2xl font-bold text-gray-900">학생별 학습</h2>
        <p className="text-sm text-gray-500 mt-1">학생을 누르면 나간 학습지와 점수가 보여요. 채점 안 된 학습지는 <b>채점</b>을 눌러 문항마다 O·X로 채점하세요.</p>
      </div>
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      <div className="grid md:grid-cols-[15rem_1fr] gap-4 items-start">
        {/* 왼쪽: 학생 목록 */}
        <aside className="bg-white rounded-xl border border-gray-200 overflow-hidden md:sticky md:top-4">
          <div className="grid grid-cols-2 border-b border-gray-200 text-sm" role="tablist">
            {(["grade", "class"] as const).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`py-2.5 ${mode === m ? "font-semibold text-gray-900" : "text-gray-500 bg-gray-50"}`}>
                {m === "grade" ? "학년" : "반"}
              </button>
            ))}
          </div>
          <div className="p-2 space-y-2 border-b border-gray-200">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="학생 이름 검색" aria-label="학생 이름 검색" className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm" />
            <button
              onClick={() => setOpen(allOpen ? new Set(groups.map((g) => `closed:${g.key}`)) : new Set(groups.map((g) => g.key)))}
              className="px-2.5 py-1 rounded-lg border border-gray-300 text-xs text-gray-700 hover:bg-gray-50"
            >
              {allOpen ? "전체 닫기" : "전체 열기"}
            </button>
          </div>
          <ul className="max-h-[70vh] overflow-y-auto" data-testid="lesson-students">
            {!roster && <li className="p-3 text-sm text-gray-400">불러오는 중…</li>}
            {roster && groups.length === 0 && <li className="p-3 text-sm text-gray-400">{roster.students.length ? "찾는 학생이 없어요." : "반에 등록된 학생이 없어요."}</li>}
            {groups.map((g) => (
              <li key={g.key}>
                <button onClick={() => toggle(g.key, g.students)} aria-expanded={isOpen(g.key, g.students)} className="w-full flex items-center gap-2 px-3 py-2.5 border-b border-gray-100 text-sm text-gray-800 hover:bg-gray-50">
                  <span className="text-gray-400 text-xs">{isOpen(g.key, g.students) ? "▼" : "▶"}</span>
                  {g.label}
                  <span className="ml-auto text-xs text-gray-500">{g.students.length}명</span>
                </button>
                {isOpen(g.key, g.students) && (
                  <ul>
                    {g.students.map((s) => (
                      <li key={s.id}>
                        <button
                          onClick={() => go(s.id)}
                          aria-current={s.id === selected ? "true" : undefined}
                          className={`w-full text-left pl-8 pr-3 py-2.5 border-b border-gray-100 text-sm ${s.id === selected ? "bg-emerald-50 text-emerald-800 font-semibold" : "text-gray-700 hover:bg-gray-50"}`}
                        >
                          {s.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </aside>

        {/* 오른쪽: 학생의 학습지 / 유형분석 */}
        <section className="bg-white rounded-xl border border-gray-200 min-h-[24rem]">
          {!selected ? (
            <p className="p-8 text-center text-sm text-gray-400">왼쪽에서 학생을 고르세요.</p>
          ) : (
            <>
              <div className="flex items-end gap-6 px-5 border-b border-gray-200">
                <h3 className="py-3 font-bold text-gray-900">{student?.name ?? ""}</h3>
                {(
                  [
                    ["sheets", "학습지"],
                    ["book", "교재"],
                    ["types", "유형분석"],
                    ["clinic", "오답 클리닉"],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} onClick={() => go(selected, k)} className={`py-3 text-sm border-b-2 -mb-px ${tab === k ? "border-emerald-700 text-emerald-800 font-bold" : "border-transparent text-gray-500 hover:text-gray-900"}`}>
                    {label}
                  </button>
                ))}
              </div>
              {tab === "book" ? (
                <BookPanel key={selected} studentId={selected} initialBookId={params.get("book") ?? undefined} />
              ) : tab === "types" ? (
                <TypeAnalysis studentId={selected} />
              ) : tab === "clinic" ? (
                <ClinicPanel key={selected} studentId={selected} onMade={loadRows} />
              ) : (
                <div className="p-4">
                  <input value={sheetQuery} onChange={(e) => setSheetQuery(e.target.value)} placeholder="학습지명 검색" aria-label="학습지명 검색" className="mb-3 w-full max-w-xs border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
                  {!rows && <p className="text-sm text-gray-400">불러오는 중…</p>}
                  {rows && shown.length === 0 && <p className="text-sm text-gray-400 py-6 text-center">{rows.length ? "찾는 학습지가 없어요." : "아직 이 학생에게 나간 학습지가 없어요. 수업 준비 → 학습지에서 출제하세요."}</p>}
                  {shown.length > 0 && (
                    <table className="w-full text-sm" data-testid="lesson-sheets">
                      <thead>
                        <tr className="text-xs text-gray-500 border-b border-gray-200">
                          <th className="py-2 px-2 text-left font-medium hidden md:table-cell">학년</th>
                          <th className="py-2 px-2 text-left font-medium hidden md:table-cell">분류</th>
                          <th className="py-2 px-2 text-left font-medium">학습지명</th>
                          <th className="py-2 px-2 text-center font-medium">출제일</th>
                          <th className="py-2 px-2 text-center font-medium">미리보기</th>
                          <th className="py-2 px-2 text-center font-medium">채점</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shown.map((r) => {
                          const s = r.submission;
                          const label = gradeLabel(s);
                          const done = s?.status === "graded";
                          return (
                            <tr key={r.id} className="border-b border-gray-100">
                              <td className="py-3 px-2 text-gray-600 hidden md:table-cell whitespace-nowrap">{r.worksheet.grade ?? "-"}</td>
                              <td className="py-3 px-2 text-gray-600 hidden md:table-cell whitespace-nowrap">{r.worksheet.category ?? "-"}</td>
                              <td className="py-3 px-2">
                                <div className="font-medium text-gray-900">{r.title}</div>
                                <div className="text-xs text-amber-700">{r.worksheet.summary}</div>
                                <div className="text-xs text-gray-400">{r.className}</div>
                              </td>
                              <td className="py-3 px-2 text-center text-gray-600 whitespace-nowrap">{shortDate(r.assignedAt)}</td>
                              <td className="py-3 px-2 text-center">
                                <a href={`/worksheets/${r.worksheet.id}/print`} target="_blank" rel="noreferrer" className="inline-block px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50" title="학습지 보기" aria-label={`${r.title} 미리보기`}>
                                  🔍
                                </a>
                              </td>
                              <td className="py-3 px-2 text-center">
                                <button
                                  onClick={() => setGrading(r)}
                                  data-testid="grade-btn"
                                  className={`min-w-[5.5rem] px-3 py-2 rounded-lg whitespace-nowrap font-medium ${
                                    !s ? "bg-emerald-700 text-white hover:bg-emerald-800" : done ? "border border-gray-300 text-gray-800 hover:bg-gray-50" : "border border-amber-300 bg-amber-50 text-amber-800"
                                  }`}
                                >
                                  {label}
                                </button>
                                {s && s.review > 0 && <div className="text-[11px] text-amber-700 mt-0.5">확인 필요 {s.review}</div>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
      {grading && selected && <GradePanel assignmentId={grading.id} studentId={selected} onClose={() => setGrading(null)} onChanged={loadRows} />}
    </div>
  );
}
