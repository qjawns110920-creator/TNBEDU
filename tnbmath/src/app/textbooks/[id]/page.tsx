"use client";

// 수업 준비 → 교재 → 교재 한 권: 학생 없이 쪽별 문제·정답·해설을 보고, 문항마다 해설강의(▶)를 넣는다.
// '받은 학생' 탭: 이 교재를 받은 학생(내 반)과 진도. 누르면 학생별 학습 → 교재 탭으로 간다.
import { useCancelBook } from "@/components/lessons/CancelBookDialog";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import MathText from "@/components/MathText";
import ProblemCard, { type CardProblem } from "@/components/math/ProblemCard";
import LectureButton, { useLectureFlags } from "@/components/lecture/LectureButton";
import LectureBulkDialog from "@/components/lecture/LectureBulkDialog";
import { answerDisplay } from "@/lib/math-preview";
import { pageLabel } from "@/lib/textbook";

interface Item {
  refId: string;
  label: string;
  correct: string;
  choicesCount: number | null;
  multi: number;
  problemId: string | null;
}
interface Page {
  page: number;
  lectureCount: number;
  items: Item[];
}
interface Outline {
  book: { id: string; title: string; grade: string | null; source: string | null; itemCount: number; deletedAt: string | null };
  sections: { title: string; pages: Page[] }[];
  lectureCount: number;
}
interface StudentRow {
  studentId: string;
  name: string;
  grade: string | null;
  className: string;
  assignmentId: string;
  total: number;
  marked: number;
  wrong: number;
  review: number;
  complete: boolean;
}
type Problem = CardProblem & { solution: string | null };

export default function TextbookPage() {
  const { id } = useParams<{ id: string }>();
  const [outline, setOutline] = useState<Outline | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"pages" | "students">("pages");
  const [page, setPage] = useState<number | null>(null);
  const [reload, setReload] = useState(0);

  const load = useCallback(() => {
    fetch(`/api/textbooks/${id}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "교재를 불러오지 못했어요.");
        setOutline(d);
        setPage((cur) => cur ?? d.sections[0]?.pages[0]?.page ?? null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "오류"));
  }, [id]);
  useEffect(() => {
    load();
  }, [load, reload]);

  const pages = useMemo(() => outline?.sections.flatMap((s) => s.pages) ?? [], [outline]);
  const idx = pages.findIndex((p) => p.page === page);
  const cur = idx >= 0 ? pages[idx] : null;

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!outline) return <p className="text-sm text-gray-400">불러오는 중…</p>;
  const { book } = outline;

  return (
    <div className="max-w-6xl space-y-4">
      <div>
        <Link href="/textbooks" className="text-sm text-gray-500 hover:text-gray-700">
          ← 교재 목록
        </Link>
        <h1 className="text-2xl font-bold text-gray-900 mt-1">{book.title}</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {[book.grade, `${book.itemCount}문제`, `${pages.length}쪽`, `해설강의 ${outline.lectureCount}문항`].filter(Boolean).join(" · ")}
          {book.deletedAt && <span className="ml-2 text-rose-600">휴지통에 있는 교재예요</span>}
        </p>
      </div>

      <div className="flex gap-1 border-b border-gray-200" role="tablist">
        {(
          [
            ["pages", "쪽별 문제"],
            ["students", "받은 학생"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm -mb-px border-b-2 ${tab === k ? "border-emerald-700 text-emerald-800 font-semibold" : "border-transparent text-gray-500 hover:text-gray-700"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "students" ? (
        <Students bookId={book.id} bookTitle={book.title} onChanged={load} />
      ) : (
        <div className="grid gap-4 md:grid-cols-[220px_1fr] items-start">
          {/* 휴대폰: 쪽 목록 대신 고르기 칸(쪽이 수백 개라 목록이 화면을 다 차지한다) */}
          <select
            value={page ?? ""}
            onChange={(e) => setPage(Number(e.target.value))}
            aria-label="쪽 고르기"
            className="md:hidden w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
          >
            {outline.sections.map((s) => (
              <optgroup key={s.title} label={s.title}>
                {s.pages.map((p) => (
                  <option key={p.page} value={p.page}>
                    {pageLabel(p.page)} · {p.items.length}문항{p.lectureCount ? ` · ▶${p.lectureCount}` : ""}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <nav aria-label="쪽 목록" className="hidden md:block bg-white rounded-xl border border-gray-100 shadow-sm max-h-[75vh] overflow-y-auto">
            {outline.sections.map((s) => (
              <div key={s.title} className="py-1">
                <div className="px-3 pt-2 pb-1 text-xs font-semibold text-gray-500">{s.title}</div>
                <div>
                  {s.pages.map((p) => (
                    <button
                      key={p.page}
                      onClick={() => setPage(p.page)}
                      aria-current={p.page === page ? "page" : undefined}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 text-sm ${p.page === page ? "bg-emerald-50 text-emerald-800 font-medium" : "text-gray-700 hover:bg-gray-50"}`}
                    >
                      <span>{pageLabel(p.page)}</span>
                      <span className="text-xs text-gray-400">{p.items.length}문항</span>
                      {p.lectureCount > 0 && (
                        <span className="ml-auto text-xs text-sky-600" title={`해설강의 ${p.lectureCount}개`}>
                          ▶{p.lectureCount}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </nav>
          {cur ? (
            <PageView
              key={cur.page}
              bookId={book.id}
              title={`${book.title} · ${pageLabel(cur.page)}`}
              page={cur}
              onLecturesChanged={() => setReload((v) => v + 1)}
              prev={idx > 0 ? pages[idx - 1].page : null}
              next={idx < pages.length - 1 ? pages[idx + 1].page : null}
              go={setPage}
            />
          ) : (
            <p className="text-sm text-gray-400">쪽이 없어요.</p>
          )}
        </div>
      )}
    </div>
  );
}

function PageView({
  bookId,
  title,
  page,
  onLecturesChanged,
  prev,
  next,
  go,
}: {
  bookId: string;
  title: string;
  page: Page;
  onLecturesChanged: () => void;
  prev: number | null;
  next: number | null;
  go: (p: number) => void;
}) {
  const [bulkOpen, setBulkOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState<Record<string, Problem | null | "loading">>({});
  const rows = useMemo(() => page.items.filter((i) => i.problemId).map((i) => ({ problemId: i.problemId!, label: i.label })), [page]);
  const lectures = useLectureFlags(
    rows.map((r) => r.problemId),
    version
  );

  async function toggle(it: Item) {
    if (it.refId in open) {
      setOpen((o) => {
        const rest = { ...o };
        delete rest[it.refId];
        return rest;
      });
      return;
    }
    setOpen((o) => ({ ...o, [it.refId]: "loading" }));
    const r = await fetch(`/api/textbooks/${bookId}?item=${it.refId}`);
    const d = await r.json().catch(() => ({}));
    setOpen((o) => ({ ...o, [it.refId]: d.problem ?? null }));
  }

  const allOpen = page.items.length > 0 && page.items.every((i) => i.refId in open);
  const btn = "px-2.5 py-1.5 rounded-lg border text-xs";
  return (
    <section className="bg-white rounded-xl border border-gray-100 shadow-sm" aria-label={title}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100">
        <h2 className="font-semibold text-gray-900">{title.split(" · ").pop()}</h2>
        <span className="text-xs text-gray-400">{page.items.length}문항</span>
        <span className="flex-1" />
        <button
          onClick={() => (allOpen ? setOpen({}) : page.items.forEach((i) => !(i.refId in open) && toggle(i)))}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-50`}
        >
          {allOpen ? "모두 접기" : "모두 펼치기"}
        </button>
        <button onClick={() => setBulkOpen(true)} disabled={!rows.length} className={`${btn} border-sky-300 text-sky-700 bg-white disabled:opacity-40`} title="이 쪽 문항들에 유튜브 해설강의 링크를 한꺼번에 넣어요">
          ▶ 강의 일괄
        </button>
      </div>
      <ul className="divide-y divide-gray-100" data-testid="textbook-items">
        {page.items.map((it) => {
          const sol = open[it.refId];
          return (
            <li key={it.refId}>
              <div className="flex items-center gap-3 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-800">
                    {it.label}
                    {it.multi > 1 && <span className="ml-2 text-xs text-blue-600">정답 {it.multi}개</span>}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    정답 <b className="text-emerald-700"><MathText text={answerDisplay(it.correct)} /></b>
                  </div>
                </div>
                {it.problemId && (
                  <LectureButton
                    problemId={it.problemId}
                    has={!!lectures.flags[it.problemId]}
                    title={`${title} ${it.label}`}
                    onChanged={(v) => {
                      lectures.set(it.problemId!, v);
                      onLecturesChanged();
                    }}
                  />
                )}
                {it.problemId && (
                  <button onClick={() => toggle(it)} aria-expanded={it.refId in open} className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-50`}>
                    {it.refId in open ? "접기" : "문제·해설"}
                  </button>
                )}
              </div>
              {it.refId in open && (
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
      </ul>
      <div className="grid grid-cols-2 gap-3 p-4 border-t border-gray-100">
        <button onClick={() => prev !== null && go(prev)} disabled={prev === null} className="py-2 rounded-lg border border-gray-200 text-sm text-gray-600 disabled:opacity-40">
          ← 이전 쪽
        </button>
        <button onClick={() => next !== null && go(next)} disabled={next === null} className="py-2 rounded-lg border border-gray-200 text-sm text-gray-600 disabled:opacity-40">
          다음 쪽 →
        </button>
      </div>
      {bulkOpen && (
        <LectureBulkDialog
          title={title}
          rows={rows}
          onClose={() => setBulkOpen(false)}
          onSaved={() => {
            setBulkOpen(false);
            setVersion((v) => v + 1);
            onLecturesChanged();
          }}
        />
      )}
    </section>
  );
}

function Students({ bookId, bookTitle, onChanged }: { bookId: string; bookTitle: string; onChanged: () => void }) {
  const [rows, setRows] = useState<StudentRow[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  const cancelBook = useCancelBook((t) => {
    setNotice(`${t.studentName} 학생의 교재 주기를 취소했어요.`);
    setVersion((v) => v + 1);
    onChanged();
  });
  useEffect(() => {
    fetch(`/api/textbooks/${bookId}?students=1`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "불러오지 못했어요.");
        setRows(d.students);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "오류"));
  }, [bookId, version]);
  const msg = (
    <>
      {cancelBook.dialog}
      {error && <p role="alert" className="mb-2 text-sm text-red-600">{error}</p>}
      {notice && <p className="mb-2 text-sm text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2">{notice}</p>}
    </>
  );
  if (!rows) return error ? msg : <p className="text-sm text-gray-400">불러오는 중…</p>;
  if (!rows.length)
    return (
      <>
      {msg}
      <p className="text-sm text-gray-500 bg-white rounded-xl border border-dashed border-gray-300 p-6 text-center">
        아직 이 교재를 받은 학생이 없어요. <Link href="/lessons" className="text-sky-700 underline">학생별 학습 → 교재 탭</Link>에서 학생에게 주세요.
      </p>
      </>
    );
  return (
    <>
    {msg}
    <ul className="bg-white rounded-xl border border-gray-100 shadow-sm divide-y divide-gray-100" data-testid="textbook-students">
      {rows.map((s) => {
        const pct = s.total ? Math.round((s.marked / s.total) * 100) : 0;
        return (
          <li key={s.assignmentId + s.studentId} className="flex items-center">
            <Link href={`/lessons?student=${s.studentId}&tab=book&book=${s.assignmentId}`} className="flex-1 min-w-0 flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-gray-50">
              <span className="font-medium text-gray-900 w-24 truncate">{s.name}</span>
              <span className="text-xs text-gray-500 w-28 truncate">{s.className}</span>
              <span className="flex-1 min-w-[120px] h-2 rounded-full bg-gray-100 overflow-hidden" aria-label={`진도 ${pct}%`}>
                <span className="block h-full bg-emerald-500" style={{ width: `${pct}%` }} />
              </span>
              <span className="text-xs text-gray-600 whitespace-nowrap">
                채점 {s.marked}/{s.total}
                {s.wrong > 0 && <span className="text-rose-600"> · 틀림 {s.wrong}</span>}
                {s.review > 0 && <span className="text-amber-700"> · 확인 필요 {s.review}</span>}
              </span>
              <span className="text-xs text-sky-700">채점하러 가기 →</span>
            </Link>
            <button
              onClick={() => {
                setNotice("");
                cancelBook.ask({ assignmentId: s.assignmentId, studentId: s.studentId, bookTitle, studentName: s.name });
              }}
              aria-label={`${s.name} 교재 주기 취소`}
              className="mr-3 shrink-0 px-2.5 py-1 rounded-lg border border-rose-200 text-xs text-rose-600 hover:bg-rose-50"
            >
              주기 취소
            </button>
          </li>
        );
      })}
    </ul>
    </>
  );
}
