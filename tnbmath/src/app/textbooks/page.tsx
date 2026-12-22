"use client";

// 수업 준비 → 교재: 학원에서 쓰는 종이 교재(쪽마다 채점) 목록. 학생을 고르지 않고 교재를 만들고·고치고·지우고,
// 교재를 누르면 쪽별 문제·정답·해설과 해설강의 넣기(/textbooks/[id]).
// 서버: GET /api/textbooks?library=1, /api/textbooks/[id] (src/lib/textbook-library.ts)
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface LibBook {
  id: string;
  title: string;
  grade: string | null;
  source: string | null;
  itemCount: number;
  pageCount: number;
  studentCount: number;
  lectureCount: number;
  createdAt: string;
  deletedAt: string | null;
}
interface Source {
  source: string;
  total: number;
  withPage: number;
  withAnswer: number;
}

const field = "border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm";

export default function TextbooksPage() {
  const [data, setData] = useState<{ books: LibBook[]; trash: LibBook[]; sources: Source[] } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [making, setMaking] = useState(false);
  const [showTrash, setShowTrash] = useState(false);

  const load = useCallback(() => {
    fetch("/api/textbooks?library=1")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "교재를 불러오지 못했어요.");
        setData(d);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "오류"));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function act(url: string, init: RequestInit, ok: string) {
    setError("");
    setNotice("");
    const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setError(d.error || "하지 못했어요.");
    setNotice(ok);
    load();
  }

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[260px]">
          <h1 className="text-2xl font-bold text-gray-900">교재</h1>
          <p className="text-sm text-gray-500 mt-1">
            학생이 종이로 풀고 <b>쪽마다 채점</b>하는 교재예요. 교재를 누르면 쪽별 문제·정답·해설을 보고 <b>해설강의</b>를 넣을 수 있어요. 학생에게 주는 건{" "}
            <Link href="/lessons" className="text-sky-700 underline">
              학생별 학습 → 교재 탭
            </Link>
            에서 해요.
          </p>
        </div>
        {!making && (
          <button onClick={() => setMaking(true)} className="px-3 py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium">
            + 교재 만들기
          </button>
        )}
      </div>

      {making && data && (
        <MakeBook
          sources={data.sources}
          onCancel={() => setMaking(false)}
          onMade={(msg) => {
            setMaking(false);
            setNotice(msg);
            load();
          }}
        />
      )}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {notice && <p className="text-sm text-emerald-700">{notice}</p>}

      {!data ? (
        <p className="text-sm text-gray-400">불러오는 중…</p>
      ) : data.books.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
          아직 만든 교재가 없어요. 문제은행에 출처 종류 <b>교재</b>로 문제를 넣은 뒤 <b>+ 교재 만들기</b>를 눌러 주세요.
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="textbook-list">
          {data.books.map((b) => (
            <BookCard
              key={b.id}
              book={b}
              onRename={(title, grade) => act(`/api/textbooks/${b.id}`, { method: "PATCH", body: JSON.stringify({ title, grade }) }, "이름을 바꿨어요.")}
              onTrash={() => {
                if (!confirm(`"${b.title}"을(를) 지울까요? 휴지통에 30일 동안 있다가 사라져요.`)) return;
                act(`/api/textbooks/${b.id}`, { method: "DELETE" }, "휴지통으로 옮겼어요. 아래 '지운 교재'에서 되살릴 수 있어요.");
              }}
            />
          ))}
        </ul>
      )}

      {data && data.trash.length > 0 && (
        <div className="pt-2">
          <button onClick={() => setShowTrash((v) => !v)} aria-expanded={showTrash} className="text-sm text-gray-500 hover:text-gray-700">
            {showTrash ? "▾" : "▸"} 지운 교재 {data.trash.length}개 <span className="text-xs text-gray-400">(30일 뒤 사라져요)</span>
          </button>
          {showTrash && (
            <ul className="mt-2 divide-y divide-gray-100 bg-white rounded-xl border border-gray-100">
              {data.trash.map((b) => (
                <li key={b.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="flex-1 min-w-0 truncate text-gray-600">{b.title}</span>
                  <span className="text-xs text-gray-400">{b.deletedAt ? new Date(b.deletedAt).toLocaleDateString("ko-KR") : ""} 지움</span>
                  <button onClick={() => act(`/api/textbooks/${b.id}`, { method: "PATCH", body: JSON.stringify({ restore: true }) }, "되살렸어요.")} className="px-2.5 py-1 rounded-lg border border-gray-200 text-xs text-gray-700 hover:bg-gray-50">
                    되살리기
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function BookCard({ book: b, onRename, onTrash }: { book: LibBook; onRename: (title: string, grade: string) => void; onTrash: () => void }) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(b.title);
  const [grade, setGrade] = useState(b.grade ?? "");
  const pct = b.itemCount ? Math.round((b.lectureCount / b.itemCount) * 100) : 0;

  if (editing)
    return (
      <li className="bg-white rounded-xl border border-sky-200 shadow-sm p-4 space-y-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="교재 이름" className={`${field} w-full`} />
        <div className="flex flex-wrap items-center gap-2">
          <input value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="학년" placeholder="학년(예: 중3)" className={`${field} w-28`} />
          <span className="text-xs text-gray-400 flex-1">바꾼 이름은 학생 앱에도 보여요</span>
          <button onClick={() => setEditing(false)} className="px-3 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-600">
            취소
          </button>
          <button
            onClick={() => {
              setEditing(false);
              onRename(title, grade);
            }}
            disabled={!title.trim()}
            className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-sm disabled:opacity-40"
          >
            저장
          </button>
        </div>
      </li>
    );

  return (
    <li className="relative bg-white rounded-xl border border-gray-100 shadow-sm hover:border-emerald-200 transition-colors">
      <Link href={`/textbooks/${b.id}`} className="block p-4 pr-12">
        <div className="font-semibold text-gray-900">{b.title}</div>
        <div className="text-xs text-gray-500 mt-1">
          {[b.grade, `${b.itemCount}문제`, `${b.pageCount}쪽`, `학생 ${b.studentCount}명`].filter(Boolean).join(" · ")}
        </div>
        <div className="mt-3 flex items-center gap-2 text-xs">
          <span className="text-sky-700 font-medium whitespace-nowrap">▶ 해설강의 {b.lectureCount}/{b.itemCount}</span>
          <span className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
            <span className="block h-full bg-sky-400" style={{ width: `${pct}%` }} />
          </span>
        </div>
      </Link>
      <button onClick={() => setMenu((v) => !v)} aria-label={`${b.title} 메뉴`} aria-expanded={menu} className="absolute top-3 right-3 w-8 h-8 rounded-lg text-gray-400 hover:bg-gray-100">
        ⋮
      </button>
      {menu && (
        <div className="absolute top-11 right-3 z-10 w-32 rounded-lg border border-gray-200 bg-white shadow-lg py-1 text-sm" onMouseLeave={() => setMenu(false)}>
          <button
            onClick={() => {
              setMenu(false);
              setEditing(true);
            }}
            className="block w-full text-left px-3 py-1.5 hover:bg-gray-50"
          >
            이름 바꾸기
          </button>
          <button
            onClick={() => {
              setMenu(false);
              onTrash();
            }}
            className="block w-full text-left px-3 py-1.5 text-rose-600 hover:bg-rose-50"
          >
            지우기
          </button>
        </div>
      )}
    </li>
  );
}

function MakeBook({ sources, onCancel, onMade }: { sources: Source[]; onCancel: () => void; onMade: (msg: string) => void }) {
  const [source, setSource] = useState(sources[0]?.source ?? "");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const src = sources.find((s) => s.source === source);

  async function make() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/textbooks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, title: title.trim() || source }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "만들지 못했어요.");
      const skipped = [d.noPage ? `쪽 번호 없는 문제 ${d.noPage}개` : "", d.noAnswer ? `정답 없는 문제 ${d.noAnswer}개` : ""].filter(Boolean).join(", ");
      onMade(`"${d.book.title}" ${d.book.itemCount}문제로 만들었어요.${skipped ? ` (${skipped}는 뺐어요)` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3 text-sm" data-testid="make-textbook">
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
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="교재 이름(비우면 출처 이름)" aria-label="새 교재 이름" className={`${field} w-56`} />
          <button onClick={make} disabled={busy || !source} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white disabled:opacity-40">
            {busy ? "만드는 중…" : "교재로 만들기"}
          </button>
          {src && (
            <span className="text-xs text-gray-500">
              쪽 번호 있음 {src.withPage} · 정답 있음 {src.withAnswer} / {src.total}
            </span>
          )}
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <button onClick={onCancel} className="text-xs text-gray-500 underline">
        닫기
      </button>
    </div>
  );
}
