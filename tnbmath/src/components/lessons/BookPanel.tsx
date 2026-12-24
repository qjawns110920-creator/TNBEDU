"use client";

// 학생별 학습 → 교재: 학생에게 준 교재를 쪽마다 채점한다.
// 왼쪽 단원별 쪽 목록(진도), 오른쪽 그 쪽 문항(정답·학생 답·O/X). O/X는 누를 때마다 저장(터치 채점과 같은 API).
// 쪽을 체크하고 '선택한 쪽 오답학습지'를 누르면 그 쪽들의 X 문제로 학습지를 만들어 이 학생에게 숙제로 낸다.
// 서버: /api/textbooks/*, 계산: src/lib/textbook.ts
import { useCancelBook } from "@/components/lessons/CancelBookDialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MathText from "@/components/MathText";
import ProblemCard, { type CardProblem } from "@/components/math/ProblemCard";
import { answerDisplay } from "@/lib/math-preview";
import { pageLabel, pageProgress, progressText, type ItemState, type PageProgress } from "@/lib/textbook";
import LectureButton, { useLectureFlags } from "@/components/lecture/LectureButton";
import LectureBulkDialog from "@/components/lecture/LectureBulkDialog";

interface BookRow {
  assignmentId: string;
  title: string;
  worksheetId: string;
  total: number;
  marked: number;
  wrong: number;
}
interface Overview {
  student: { id: string; name: string };
  classes: { id: string; name: string }[];
  books: BookRow[];
  available: { id: string; title: string; itemCount: number }[];
}
interface Item {
  refId: string;
  label: string;
  page: number;
  correct: string;
  choicesCount: number | null;
  selected: string;
  state: ItemState;
  problemId: string | null;
}
interface Page {
  page: number;
  items: Item[];
}
interface BookView {
  assignment: { id: string; title: string };
  sections: { title: string; pages: Page[] }[];
}
type Problem = CardProblem & { solution: string | null };

export default function BookPanel({ studentId, initialBookId }: { studentId: string; initialBookId?: string }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [bookId, setBookId] = useState<string>(initialBookId ?? ""); // 고른 교재(assignmentId). 수업 준비 → 교재에서 오면 그 교재부터
  const [view, setView] = useState<BookView | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(0);
  const [giving, setGiving] = useState(false);
  const [making, setMaking] = useState(false);
  const [openSol, setOpenSol] = useState<Record<string, Problem | null | "loading">>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const cancelBook = useCancelBook((t) => {
    setError("");
    setNotice(`'${t.bookTitle}' 교재 주기를 취소했어요.`);
    setBookId("");
    setView(null);
    loadOverview();
  });

  const loadOverview = useCallback(() => {
    fetch(`/api/textbooks/students/${studentId}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "교재를 불러오지 못했어요.");
        setOverview(d);
        setBookId((cur) => (cur && d.books.some((b: BookRow) => b.assignmentId === cur) ? cur : (d.books[d.books.length - 1]?.assignmentId ?? "")));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "오류"));
  }, [studentId]);
  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!bookId) return;
    let cancelled = false;
    setView(null);
    setChecked(new Set());
    setOpenSol({});
    fetch(`/api/textbooks/assignments/${bookId}/students/${studentId}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "교재를 불러오지 못했어요.");
        if (cancelled) return;
        setView(d);
        // 처음에는 아직 다 채점하지 않은 첫 쪽
        const pages: Page[] = d.sections.flatMap((s: BookView["sections"][number]) => s.pages);
        const first = pages.find((p) => !pageProgress(p.items.map((i) => i.state)).complete) ?? pages[0];
        setPage(first?.page ?? null);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "오류"));
    return () => {
      cancelled = true;
    };
  }, [bookId, studentId]);

  const pages = useMemo(() => view?.sections.flatMap((s) => s.pages) ?? [], [view]);
  const progressOf = useMemo(() => {
    const m = new Map<number, PageProgress>();
    for (const p of pages) m.set(p.page, pageProgress(p.items.map((i) => i.state)));
    return m;
  }, [pages]);
  const cur = pages.find((p) => p.page === page) ?? null;
  const curIndex = cur ? pages.indexOf(cur) : -1;
  const curSection = view?.sections.find((s) => s.pages.some((p) => p.page === page))?.title ?? "";
  // 해설강의: 이 쪽 문항들의 ▶ 색과 '한꺼번에' 창
  const [bulkOpen, setBulkOpen] = useState(false);
  const [lectureReload, setLectureReload] = useState(0);
  const lectureRows = useMemo(() => (cur?.items ?? []).filter((i) => i.problemId).map((i) => ({ problemId: i.problemId!, label: i.label })), [cur]);
  const lectureFlags = useLectureFlags(lectureRows.map((r) => r.problemId), lectureReload, studentId);

  // 화면은 바로 바꾸고, 저장은 누른 순서대로
  function send(marks: { refId: string; mark: "O" | "X" | null }[]) {
    if (!view) return;
    const byRef = new Map(marks.map((m) => [m.refId, m.mark]));
    setView((v) =>
      v
        ? {
            ...v,
            sections: v.sections.map((s) => ({
              ...s,
              pages: s.pages.map((p) => ({
                ...p,
                items: p.items.map((it) => {
                  if (!byRef.has(it.refId)) return it;
                  const mark = byRef.get(it.refId)!;
                  return { ...it, state: mark ?? (it.selected.trim() ? "review" : "none") };
                }),
              })),
            })),
          }
        : v
    );
    setSaving((n) => n + 1);
    const url = `/api/assignments/${view.assignment.id}/students/${studentId}/marks`;
    queue.current = queue.current
      .then(async () => {
        const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ marks }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "저장하지 못했어요.");
        setError("");
      })
      .catch((e) => setError(`${e instanceof Error ? e.message : "오류"} — 탭을 다시 눌러 확인해 주세요.`))
      .finally(() => setSaving((n) => n - 1));
  }
  const tap = (it: Item, mark: "O" | "X") => send([{ refId: it.refId, mark: it.state === mark ? null : mark }]);
  function all(mark: "O" | "X" | null) {
    if (!cur) return;
    if (mark === null && !confirm(`${pageLabel(cur.page)}의 채점을 모두 지울까요?`)) return;
    send(cur.items.map((it) => ({ refId: it.refId, mark })));
  }

  async function toggleSol(it: Item) {
    if (it.refId in openSol) {
      setOpenSol((s) => {
        const n = { ...s };
        delete n[it.refId];
        return n;
      });
      return;
    }
    setOpenSol((s) => ({ ...s, [it.refId]: "loading" }));
    const r = await fetch(`/api/textbooks/assignments/${bookId}/students/${studentId}?item=${it.refId}`);
    const d = await r.json().catch(() => ({}));
    setOpenSol((s) => (it.refId in s ? { ...s, [it.refId]: d.problem ?? null } : s));
  }

  async function makeWrongSheet() {
    if (!view || checked.size === 0) return;
    const ps = [...checked].sort((a, b) => a - b);
    const wrong = ps.reduce((n, p) => n + (progressOf.get(p)?.wrong ?? 0), 0);
    if (!wrong) {
      setError("고른 쪽에 틀린(X) 문제가 없어요.");
      return;
    }
    if (!confirm(`고른 ${ps.length}쪽의 틀린 문제 ${wrong}개로 학습지를 만들어 이 학생에게 숙제로 낼까요?`)) return;
    setMaking(true);
    setError("");
    try {
      const r = await fetch(`/api/textbooks/assignments/${view.assignment.id}/students/${studentId}/wrong-sheet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pages: ps }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "만들지 못했어요.");
      setNotice(`"${d.title}" ${d.count}문제를 숙제로 냈어요. 학습지 탭에서 볼 수 있어요.`);
      setChecked(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류");
    } finally {
      setMaking(false);
    }
  }

  if (!overview) return <p className="p-4 text-sm text-gray-400">{error || "불러오는 중…"}</p>;

  const book = overview.books.find((b) => b.assignmentId === bookId);
  const btn = "px-3 py-1.5 rounded-lg border text-sm disabled:opacity-40";

  return (
    <div data-testid="book-panel">
      {/* 위: 교재 고르기 · 교재 주기 · 오답학습지 */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-200">
        {overview.books.length > 0 && (
          <select value={bookId} onChange={(e) => setBookId(e.target.value)} aria-label="교재 고르기" className="min-w-[14rem] border border-gray-300 rounded-lg px-3 py-2 text-sm font-semibold text-gray-800 bg-gray-50">
            {overview.books.map((b) => (
              <option key={b.assignmentId} value={b.assignmentId}>
                {b.title} ({b.marked}/{b.total})
              </option>
            ))}
          </select>
        )}
        <button onClick={() => setGiving((g) => !g)} className={`${btn} border-gray-300 text-gray-700 hover:bg-gray-50`}>
          + 교재 주기
        </button>
        {book && (
          <button onClick={() => overview && cancelBook.ask({ assignmentId: book.assignmentId, studentId, bookTitle: book.title, studentName: overview.student.name })} className={`${btn} border-rose-200 text-rose-600 hover:bg-rose-50`} data-testid="book-cancel">
            교재 주기 취소
          </button>
        )}
        {view && (
          <button onClick={makeWrongSheet} disabled={checked.size === 0 || making} className="ml-auto px-4 py-2 rounded-lg bg-sky-500 text-white text-sm font-semibold hover:bg-sky-600 disabled:opacity-40" data-testid="book-wrong-sheet">
            {making ? "만드는 중…" : `⊕ 선택한 쪽 오답학습지${checked.size ? ` (${checked.size}쪽)` : ""}`}
          </button>
        )}
      </div>
      {giving && (
        <GiveBook
          studentId={studentId}
          overview={overview}
          onDone={(assignmentId) => {
            setGiving(false);
            setBookId(assignmentId);
            loadOverview();
          }}
        />
      )}
      {cancelBook.dialog}
      {error && <p className="px-4 py-2 text-sm text-red-600 bg-red-50">{error}</p>}
      {notice && <p className="px-4 py-2 text-sm text-emerald-800 bg-emerald-50">{notice}</p>}

      {overview.books.length === 0 ? (
        <p className="p-8 text-center text-sm text-gray-400">
          아직 이 학생에게 준 교재가 없어요. <b>+ 교재 주기</b>를 눌러 주세요.
        </p>
      ) : !view ? (
        <p className="p-4 text-sm text-gray-400">불러오는 중…</p>
      ) : (
        <div className="grid xl:grid-cols-[15rem_1fr] min-h-[32rem]">
          {/* 왼쪽: 단원별 쪽 목록 */}
          <div className="border-b xl:border-b-0 xl:border-r border-gray-200">
            <div className="flex items-center px-3 py-2 text-xs text-gray-500 border-b border-gray-200">
              <span className="w-8">선택</span>
              <span>페이지</span>
              <span className="ml-auto">진도 확인</span>
            </div>
            <ul className="max-h-[40vh] xl:max-h-[70vh] overflow-y-auto" data-testid="book-pages">
              {view.sections.map((s, si) => (
                <li key={`${si}-${s.title}`}>
                  <div className="px-3 py-2 bg-gray-50 text-xs font-semibold text-gray-600 border-b border-gray-100">{s.title}</div>
                  <ul>
                    {s.pages.map((p) => {
                      const pr = progressOf.get(p.page)!;
                      const on = p.page === page;
                      return (
                        <li key={p.page} className={`flex items-center px-3 border-b border-gray-100 ${on ? "bg-sky-50" : "hover:bg-gray-50"}`}>
                          <input
                            type="checkbox"
                            checked={checked.has(p.page)}
                            onChange={() =>
                              setChecked((c) => {
                                const n = new Set(c);
                                if (n.has(p.page)) n.delete(p.page);
                                else n.add(p.page);
                                return n;
                              })
                            }
                            aria-label={`${pageLabel(p.page)} 선택`}
                            className="w-4 h-4 mr-4"
                          />
                          <button onClick={() => setPage(p.page)} aria-current={on ? "true" : undefined} className={`flex-1 flex items-center py-3 text-left text-sm ${on ? "text-sky-600 font-bold" : "text-gray-700"}`}>
                            {pageLabel(p.page)}
                            {pr.wrong > 0 && <span className="ml-2 text-[11px] text-rose-500">X {pr.wrong}</span>}
                            {pr.review > 0 && <span className="ml-2 text-[11px] text-amber-700">확인 {pr.review}</span>}
                            <span className={`ml-auto text-xs rounded px-2 py-1 ${pr.complete ? "bg-gray-100 text-gray-500" : pr.marked ? "bg-amber-50 text-amber-700" : "text-gray-300"}`}>{progressText(pr) || "-"}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          </div>

          {/* 오른쪽: 고른 쪽 채점 */}
          <div className="flex flex-col min-w-0">
            <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-200">
              <span className="text-xs text-gray-500">{saving > 0 ? "저장 중…" : "채점 기록은 누를 때마다 저장돼요."}</span>
              <span className="ml-auto" />
              <button onClick={() => setBulkOpen(true)} disabled={!lectureRows.length} className={`${btn} border-sky-300 text-sky-700 bg-white`} title="이 쪽 문항들에 유튜브 해설강의 링크를 한꺼번에 넣어요">
                ▶ 강의 일괄
              </button>
              <button onClick={() => all(null)} disabled={!cur} className={`${btn} border-gray-300 text-gray-600 bg-white`}>
                전체 취소
              </button>
              <button onClick={() => all("O")} disabled={!cur} className={`${btn} border-emerald-400 text-emerald-700 bg-white`}>
                전체 정답
              </button>
              <button onClick={() => all("X")} disabled={!cur} className={`${btn} border-rose-300 text-rose-600 bg-white`}>
                전체 오답
              </button>
            </div>
            <div className="px-4 py-2 text-xs font-semibold text-gray-600 bg-gray-50 border-b border-gray-200">
              {curSection} · {cur ? pageLabel(cur.page) : ""}
            </div>
            <ol className="flex-1" data-testid="book-items">
              {cur?.items.map((it) => {
                const sol = openSol[it.refId];
                return (
                  <li key={it.refId} className={`border-b border-gray-100 ${it.state === "O" ? "bg-sky-50/60" : it.state === "X" ? "bg-rose-50/60" : ""}`}>
                    <div className="flex items-center gap-3 px-4 py-3">
                      <span className="w-32 shrink-0 text-sm text-gray-500 leading-tight break-keep" title={it.label}>
                        {it.label}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-base">
                          <MathText text={answerDisplay(it.correct)} />
                        </div>
                        {it.selected.trim() && (
                          <div className={`text-xs mt-0.5 ${it.state === "X" ? "text-rose-600" : "text-gray-500"}`}>
                            학생 답: <MathText text={answerDisplay(it.selected)} />
                          </div>
                        )}
                        {it.state === "review" && <div className="text-xs mt-0.5 text-amber-700">확인 필요</div>}
                      </div>
                      {it.problemId && (
                        <LectureButton problemId={it.problemId} has={!!lectureFlags.flags[it.problemId]} title={`${cur ? pageLabel(cur.page) : ""} ${it.label}`} onChanged={(v) => lectureFlags.set(it.problemId!, v)} watched={lectureFlags.watchedOf(it.problemId)} />
                      )}
                      {it.problemId && (
                        <button onClick={() => toggleSol(it)} aria-expanded={it.refId in openSol} className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-gray-50">
                          {it.refId in openSol ? "접기" : "해설"}
                        </button>
                      )}
                      <button
                        onClick={() => tap(it, "O")}
                        aria-label={`${it.label} 정답`}
                        aria-pressed={it.state === "O"}
                        className={`w-11 h-11 rounded-full border-2 text-lg font-bold ${it.state === "O" ? "border-sky-500 bg-sky-500 text-white" : "border-gray-300 text-gray-300 hover:border-sky-400"}`}
                      >
                        O
                      </button>
                      <button
                        onClick={() => tap(it, "X")}
                        aria-label={`${it.label} 오답`}
                        aria-pressed={it.state === "X"}
                        className={`w-11 h-11 rounded-full border-2 text-lg font-bold ${it.state === "X" ? "border-rose-500 bg-rose-500 text-white" : "border-gray-300 text-gray-300 hover:border-rose-400"}`}
                      >
                        X
                      </button>
                    </div>
                    {it.refId in openSol && (
                      <div className="px-4 pb-4">
                        {sol === "loading" ? (
                          <p className="text-xs text-gray-400">불러오는 중…</p>
                        ) : !sol ? (
                          <p className="text-xs text-gray-400">문제를 찾을 수 없어요.</p>
                        ) : (
                          <ProblemCard problem={sol}>
                            <div className="flex gap-3 border-t border-dashed border-gray-200 pt-2">
                              <span className="shrink-0 h-fit rounded bg-sky-50 text-sky-700 text-xs px-1.5 py-0.5">해설</span>
                              {sol.solution?.trim() ? (
                                <div className="text-sm min-w-0">
                                  <MathText text={sol.solution} />
                                </div>
                              ) : (
                                <span className="text-xs text-gray-400">해설 없음</span>
                              )}
                            </div>
                          </ProblemCard>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="grid grid-cols-2 gap-3 p-4 border-t border-gray-100">
              <button onClick={() => setPage(pages[curIndex - 1]?.page ?? page)} disabled={curIndex <= 0} className="py-3 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-600 disabled:opacity-40">
                ← 이전 페이지
              </button>
              <button onClick={() => setPage(pages[curIndex + 1]?.page ?? page)} disabled={curIndex < 0 || curIndex >= pages.length - 1} className="py-3 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-600 disabled:opacity-40">
                다음 페이지 →
              </button>
            </div>
          </div>
        </div>
      )}
      {bulkOpen && cur && (
        <LectureBulkDialog
          title={`${curSection} · ${pageLabel(cur.page)}`}
          rows={lectureRows}
          onClose={() => setBulkOpen(false)}
          onSaved={() => setLectureReload((n) => n + 1)}
        />
      )}
      {book && <p className="px-4 py-2 text-xs text-gray-400 border-t border-gray-100">채점 {book.marked}/{book.total}문항 · 다 채점하면 리포트·성취도에 들어가요. 틀린 문제는 바로 오답노트·오답 클리닉에 들어가요.</p>}
    </div>
  );
}

// 교재 주기(이미 만든 교재) + 교재 만들기(문제은행의 '교재' 문제 → 교재 한 권)
function GiveBook({ studentId, overview, onDone }: { studentId: string; overview: Overview; onDone: (assignmentId: string) => void }) {
  const given = new Set(overview.books.map((b) => b.worksheetId));
  const [books, setBooks] = useState(overview.available);
  const [worksheetId, setWorksheetId] = useState(overview.available.find((b) => !given.has(b.id))?.id ?? "");
  const [classId, setClassId] = useState(overview.classes[0]?.id ?? "");
  const [sources, setSources] = useState<{ source: string; total: number; withPage: number; withAnswer: number }[] | null>(null);
  const [source, setSource] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  async function give() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/textbooks/students/${studentId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ worksheetId, classId }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "주지 못했어요.");
      onDone(d.assignmentId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류");
    } finally {
      setBusy(false);
    }
  }

  async function openMake() {
    const r = await fetch("/api/textbooks");
    const d = await r.json().catch(() => ({}));
    setSources(d.sources ?? []);
    setSource(d.sources?.[0]?.source ?? "");
  }

  async function make() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/textbooks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, title: title.trim() || source }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "만들지 못했어요.");
      const skipped = [d.noPage ? `쪽 번호 없는 문제 ${d.noPage}개` : "", d.noAnswer ? `정답 없는 문제 ${d.noAnswer}개` : ""].filter(Boolean).join(", ");
      setMsg(`"${d.book.title}" ${d.book.itemCount}문제로 만들었어요.${skipped ? ` (${skipped}는 뺐어요)` : ""}`);
      setBooks((b) => [{ id: d.book.id, title: d.book.title, itemCount: d.book.itemCount }, ...b]);
      setWorksheetId(d.book.id);
      setSources(null);
      setTitle("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류");
    } finally {
      setBusy(false);
    }
  }

  const src = sources?.find((s) => s.source === source);
  const field = "border border-gray-300 rounded-lg px-2 py-1.5 text-sm";
  return (
    <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 space-y-3 text-sm" data-testid="give-book">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-gray-700">교재 주기</span>
        <select value={worksheetId} onChange={(e) => setWorksheetId(e.target.value)} aria-label="줄 교재" className={field}>
          {books.length === 0 && <option value="">만든 교재가 없어요</option>}
          {books.map((b) => (
            <option key={b.id} value={b.id} disabled={given.has(b.id)}>
              {b.title} · {b.itemCount}문제{given.has(b.id) ? " (이미 줌)" : ""}
            </option>
          ))}
        </select>
        {overview.classes.length > 1 && (
          <select value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="반" className={field}>
            {overview.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <button onClick={give} disabled={busy || !worksheetId || given.has(worksheetId) || !classId} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white disabled:opacity-40">
          이 학생에게 주기
        </button>
        {!sources && (
          <button onClick={openMake} className="ml-auto text-xs text-sky-700 underline">
            새 교재 만들기
          </button>
        )}
      </div>
      {!classId && <p className="text-xs text-amber-700">이 학생이 들어 있는 반이 없어 교재를 줄 수 없어요.</p>}
      {sources && (
        <div className="rounded-lg border border-gray-200 bg-white p-3 space-y-2">
          <p className="text-xs text-gray-500">
            문제은행에 출처 종류 <b>교재</b>로 넣은 문제를 쪽·번호 순서로 묶어 교재 한 권을 만들어요. <b>쪽 번호와 정답</b>이 있는 문제만 들어가요.
          </p>
          {sources.length === 0 ? (
            <p className="text-xs text-amber-700">문제은행에 출처 종류가 “교재”인 문제가 없어요. 먼저 문제 묶음 가져오기나 문제 업로드로 넣어 주세요.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="출처" className={field}>
                {sources.map((s) => (
                  <option key={s.source} value={s.source}>
                    {s.source} · {s.total}문제
                  </option>
                ))}
              </select>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="교재 이름(비우면 출처 이름)" aria-label="교재 이름" className={`${field} w-56`} />
              <button onClick={make} disabled={busy || !source} className="px-3 py-1.5 rounded-lg bg-sky-600 text-white disabled:opacity-40">
                교재로 만들기
              </button>
              {src && (
                <span className="text-xs text-gray-500">
                  쪽 번호 있음 {src.withPage} · 정답 있음 {src.withAnswer} / {src.total}
                </span>
              )}
            </div>
          )}
        </div>
      )}
      {msg && <p className="text-xs text-emerald-800">{msg}</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
