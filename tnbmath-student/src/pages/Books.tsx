import { useEffect, useMemo, useState } from "react";
import MathText from "../components/MathText";
import MathAnswerInput from "../components/MathAnswerInput";
import { answerDisplay } from "../lib/math-preview";
import LectureButton, { useLectures } from "../components/LectureButton";
import { getBook, getBooks, submitBookPage, type BookDetail, type BookPage, type BookProgress, type BookRow } from "../lib/api";

// 교재: 종이 교재로 풀고, 쪽마다 답을 내면 바로 채점된다(문제 내용은 보이지 않고 번호만).
// 목록 → 교재(단원별 쪽 목록) → 쪽(답 입력·제출)

const CIRCLE = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"];
const pageLabel = (p: number) => (p > 0 ? `${p}쪽` : "쪽 없음");

function progressBadge(p: BookProgress) {
  if (p.complete) return <span className="text-[11px] px-2 py-0.5 rounded-full bg-green-50 text-green-700">완료</span>;
  if (p.review > 0 && p.marked + p.review === p.total) return <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">확인 중</span>;
  if (p.marked > 0 || p.review > 0) return <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">{p.marked}/{p.total}</span>;
  return null;
}

export default function Books({ onDone }: { onDone: () => void }) {
  const [books, setBooks] = useState<BookRow[] | null>(null);
  const [bookId, setBookId] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (bookId) return;
    getBooks()
      .then((d) => setBooks(d.books))
      .catch((e) => setErr(e instanceof Error ? e.message : "불러오기 실패"));
  }, [bookId]);

  if (bookId) return <Book assignmentId={bookId} onBack={() => setBookId(null)} />;

  return (
    <div className="min-h-screen bg-[#f4f6f5] pb-10">
      <header className="bg-[#245B3E] text-white px-5 py-4 flex items-center gap-3 sticky top-0 z-10">
        <button onClick={onDone} className="text-white/80 text-lg leading-none" aria-label="뒤로">
          ‹
        </button>
        <span className="font-semibold">교재</span>
      </header>
      <main className="p-4 max-w-md mx-auto space-y-3">
        {err && <p className="text-sm text-red-500">{err}</p>}
        {!books && !err && <div className="bg-white rounded-2xl p-6 text-center text-gray-400 text-sm shadow-sm">불러오는 중...</div>}
        {books && books.length === 0 && <div className="bg-white rounded-2xl p-6 text-center text-gray-500 text-sm shadow-sm">아직 받은 교재가 없어요.</div>}
        {books?.map((b) => (
          <button key={b.assignmentId} onClick={() => setBookId(b.assignmentId)} className="w-full bg-white rounded-2xl p-4 shadow-sm text-left active:bg-gray-50">
            <div className="flex items-center gap-2">
              <span className="text-lg">📘</span>
              <span className="flex-1 min-w-0 font-medium text-gray-800 truncate">{b.title}</span>
              <span className="text-gray-300">›</span>
            </div>
            <div className="mt-3 h-2 rounded-full bg-gray-100 overflow-hidden">
              <div className="h-full bg-[#245B3E]" style={{ width: `${b.total ? Math.round((b.marked / b.total) * 100) : 0}%` }} />
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {b.marked}/{b.total}문제 채점{b.wrong > 0 ? ` · 틀린 문제 ${b.wrong}` : ""}
            </p>
          </button>
        ))}
      </main>
    </div>
  );
}

function Book({ assignmentId, onBack }: { assignmentId: string; onBack: () => void }) {
  const [book, setBook] = useState<BookDetail | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    getBook(assignmentId)
      .then(setBook)
      .catch((e) => setErr(e instanceof Error ? e.message : "불러오기 실패"));
  }, [assignmentId, reload]);

  const pages = useMemo(() => book?.sections.flatMap((s) => s.pages) ?? [], [book]);
  const cur = pages.find((p) => p.page === page) ?? null;

  if (cur && book) {
    const i = pages.indexOf(cur);
    return (
      <PageView
        key={`${cur.page}-${reload}`}
        assignmentId={assignmentId}
        title={book.assignment.title}
        page={cur}
        prev={pages[i - 1]?.page ?? null}
        next={pages[i + 1]?.page ?? null}
        go={setPage}
        onBack={() => setPage(null)}
        onSubmitted={() => setReload((n) => n + 1)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6f5] pb-10">
      <header className="bg-[#245B3E] text-white px-5 py-4 flex items-center gap-3 sticky top-0 z-10">
        <button onClick={onBack} className="text-white/80 text-lg leading-none" aria-label="뒤로">
          ‹
        </button>
        <span className="font-semibold truncate flex-1">{book?.assignment.title ?? "교재"}</span>
        {book && (
          <span className="text-xs bg-white/15 px-2 py-0.5 rounded-lg">
            {book.progress.marked}/{book.progress.total}
          </span>
        )}
      </header>
      <main className="p-4 max-w-md mx-auto space-y-3">
        {err && <p className="text-sm text-red-500">{err}</p>}
        {!book && !err && <div className="bg-white rounded-2xl p-6 text-center text-gray-400 text-sm shadow-sm">불러오는 중...</div>}
        {book && (
          <p className="text-xs text-gray-600 bg-white rounded-xl px-3 py-2 shadow-sm">
            종이 교재로 풀고, 쪽을 눌러 답을 낸 뒤 <b>이 쪽 제출</b>을 누르면 바로 채점돼요.
          </p>
        )}
        {book?.sections.map((s, si) => (
          <div key={`${si}-${s.title}`} className="bg-white rounded-2xl shadow-sm overflow-hidden">
            <p className="px-4 py-2.5 text-xs font-semibold text-gray-600 bg-gray-50 border-b border-gray-100">{s.title}</p>
            <ul>
              {s.pages.map((p) => (
                <li key={p.page}>
                  <button onClick={() => setPage(p.page)} className="w-full flex items-center gap-2 px-4 py-3 border-b border-gray-50 text-left active:bg-gray-50">
                    <span className="text-sm font-medium text-gray-800">{pageLabel(p.page)}</span>
                    <span className="text-xs text-gray-400">{p.items.length}문제</span>
                    {p.progress.wrong > 0 && <span className="text-[11px] text-red-500">✕ {p.progress.wrong}</span>}
                    <span className="ml-auto">{progressBadge(p.progress)}</span>
                    <span className="text-gray-300">›</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </main>
    </div>
  );
}

function PageView({
  assignmentId,
  title,
  page,
  prev,
  next,
  go,
  onBack,
  onSubmitted,
}: {
  assignmentId: string;
  title: string;
  page: BookPage;
  prev: number | null;
  next: number | null;
  go: (p: number) => void;
  onBack: () => void;
  onSubmitted: () => void;
}) {
  const open = page.items.filter((it) => it.state === "none");
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");
  const answered = open.filter((it) => (selected[it.itemId] ?? "").trim()).length;
  // 해설강의: 답을 낸 문항만 물어본다(서버도 같은 규칙으로 거른다)
  const lectures = useLectures(page.items.filter((it) => it.state !== "none").map((it) => it.itemId));

  async function submit() {
    if (answered < open.length && !confirm(`답을 안 적은 문제가 ${open.length - answered}개 있어요. 적은 답만 낼까요? (안 적은 문제는 나중에 낼 수 있어요)`)) return;
    setSubmitting(true);
    setErr("");
    try {
      await submitBookPage(
        assignmentId,
        page.page,
        open.map((it) => ({ itemId: it.itemId, selected: selected[it.itemId] ?? "" }))
      );
      onSubmitted();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "제출 실패");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f6f5] pb-32">
      <header className="bg-[#245B3E] text-white px-5 py-4 flex items-center gap-3 sticky top-0 z-10">
        <button onClick={onBack} className="text-white/80 text-lg leading-none" aria-label="쪽 목록으로">
          ‹
        </button>
        <span className="font-semibold truncate flex-1">
          {pageLabel(page.page)} <span className="text-white/70 text-sm font-normal">· {title}</span>
        </span>
        {progressBadge(page.progress)}
      </header>
      <main className="p-4 max-w-md mx-auto space-y-3">
        {page.progress.marked > 0 && (
          <p className="text-sm text-gray-700 bg-white rounded-xl px-3 py-2 shadow-sm">
            채점 {page.progress.marked}/{page.progress.total} · 맞힌 문제 {page.progress.marked - page.progress.wrong}
          </p>
        )}
        {page.items.map((it) => (
          <div
            key={it.itemId}
            className={`rounded-2xl p-4 shadow-sm space-y-3 ${
              it.state === "O" ? "bg-green-50 border border-green-100" : it.state === "X" ? "bg-red-50 border border-red-100" : it.state === "review" ? "bg-amber-50 border border-amber-200" : "bg-white"
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-gray-800">{it.label}</span>
              {it.state === "none" && (it.multi ?? 1) > 1 && <span className="text-xs text-blue-600">정답 {it.multi}개 · 모두 고르기</span>}
              {it.state === "O" && <span className="text-sm text-green-600">○ 정답</span>}
              {it.state === "X" && <span className="text-sm text-red-500">✕ 오답</span>}
              {it.state === "review" && <span className="text-sm text-amber-700">선생님 확인 중</span>}
              <span className="ml-auto" />
              <LectureButton lecture={lectures[it.itemId]} label={`${pageLabel(page.page)} ${it.label}`} />
            </div>
            {it.state === "none" ? (
              it.choicesCount ? (
                <div className="flex gap-2 flex-wrap justify-center">
                  {CIRCLE.slice(0, it.choicesCount).map((label) => {
                    const cur = selected[it.itemId] ?? "";
                    const multi = (it.multi ?? 1) > 1;
                    const on = multi ? cur.includes(label) : cur === label;
                    // 정답 여러 개: 누를 때마다 넣고 빼기(번호 순서로 "④⑤"). 하나: 그것만
                    const next = multi ? CIRCLE.filter((c) => (c === label ? !on : cur.includes(c))).join("") : on ? "" : label;
                    return (
                      <button
                        key={label}
                        onClick={() => setSelected((p) => ({ ...p, [it.itemId]: next }))}
                        className={`w-10 h-10 rounded-full text-base font-bold ${on ? "bg-[#245B3E] text-white" : "bg-gray-100 text-gray-500"}`}
                        aria-label={`${it.label} ${label}`}
                        aria-pressed={on}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <MathAnswerInput value={selected[it.itemId] ?? ""} onChange={(v) => setSelected((p) => ({ ...p, [it.itemId]: v }))} label={`${it.label} 답`} />
              )
            ) : (
              <p className="text-xs text-gray-600">
                내 답: <b>{it.selected ? <MathText text={answerDisplay(it.selected)} /> : "—"}</b>
                {it.state === "X" && it.correct && (
                  <>
                    {" "}
                    · 정답:{" "}
                    <b className="text-green-700">
                      <MathText text={answerDisplay(it.correct)} />
                    </b>
                  </>
                )}
              </p>
            )}
          </div>
        ))}
        {err && <p className="text-sm text-red-500">{err}</p>}
        <div className="grid grid-cols-2 gap-3 pt-2">
          <button onClick={() => prev !== null && go(prev)} disabled={prev === null} className="py-3 rounded-xl bg-white border border-gray-200 text-sm text-gray-600 disabled:opacity-40">
            ← 이전 쪽
          </button>
          <button onClick={() => next !== null && go(next)} disabled={next === null} className="py-3 rounded-xl bg-white border border-gray-200 text-sm text-gray-600 disabled:opacity-40">
            다음 쪽 →
          </button>
        </div>
      </main>
      {open.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 p-4 bg-gradient-to-t from-[#f4f6f5] to-transparent">
          <div className="max-w-md mx-auto">
            <button onClick={submit} disabled={submitting || answered === 0} className="w-full py-3.5 rounded-2xl bg-[#245B3E] text-white font-semibold disabled:opacity-50 shadow-lg">
              {submitting ? "채점 중..." : `이 쪽 제출 (${answered}/${open.length})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
