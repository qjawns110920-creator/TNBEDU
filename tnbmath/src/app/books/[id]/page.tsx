"use client";

// 책 편집: 책 이름·표지 문구·단원(학습지) 순서·단원마다 개념 글. 저장한 뒤 학생용/선생님용으로 인쇄한다.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { MAX_CONCEPT_CHARS, MAX_CONCEPT_PAGES, MAX_THEMES } from "@/lib/book-plan";

interface SheetInfo {
  title: string;
  itemCount: number;
  grade: string | null;
  inTrash: boolean;
}
interface ThemeRow {
  key: number;
  worksheetId: string;
  title: string;
  concept: string;
  conceptPages: number;
  open: boolean;
}
interface SheetOption {
  id: string;
  title: string;
  grade: string | null;
  itemCount: number;
}

let keySeq = 1;

export default function BookEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [themes, setThemes] = useState<ThemeRow[]>([]);
  const [sheets, setSheets] = useState<SheetOption[]>([]);
  const [trashNames, setTrashNames] = useState<Record<string, SheetInfo>>({});
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([fetch(`/api/books/${id}`).then((r) => r.json()), fetch("/api/worksheets").then((r) => r.json())])
      .then(([b, w]) => {
        if (b.error) return setError(b.error);
        setTitle(b.book.title);
        setTagline(b.book.tagline ?? "");
        const info: Record<string, SheetInfo> = {};
        setThemes(
          (b.themes ?? []).map((t: { worksheetId: string; title: string; concept: string; conceptPages: number; worksheet: SheetInfo | null }) => {
            if (t.worksheet) info[t.worksheetId] = t.worksheet;
            return { key: keySeq++, worksheetId: t.worksheetId, title: t.title, concept: t.concept, conceptPages: t.conceptPages, open: false };
          })
        );
        setTrashNames(info);
        setSheets((w.worksheets ?? []).map((s: SheetOption) => ({ id: s.id, title: s.title, grade: s.grade, itemCount: s.itemCount })));
        setLoaded(true);
      })
      .catch(() => setError("불러오지 못했어요"));
  }, [id]);

  function change(next: ThemeRow[]) {
    setThemes(next);
    setDirty(true);
    setMsg("");
  }
  function patch(key: number, p: Partial<ThemeRow>) {
    change(themes.map((t) => (t.key === key ? { ...t, ...p } : t)));
  }
  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= themes.length) return;
    const next = [...themes];
    [next[i], next[j]] = [next[j], next[i]];
    change(next);
  }

  async function save(): Promise<boolean> {
    setError("");
    const res = await fetch(`/api/books/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        tagline,
        themes: themes.filter((t) => t.worksheetId).map(({ worksheetId, title, concept, conceptPages }) => ({ worksheetId, title, concept, conceptPages })),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || "저장하지 못했어요");
      return false;
    }
    setDirty(false);
    setMsg("저장했어요");
    return true;
  }

  async function openPrint(edition: "student" | "teacher") {
    if (dirty && !(await save())) return;
    router.push(`/books/${id}/print?edition=${edition}`);
  }

  async function remove() {
    if (!confirm(`'${title}' 책을 지울까요? 묶는 방법만 지워지고 학습지와 문제는 그대로 남아요.`)) return;
    await fetch(`/api/books/${id}`, { method: "DELETE" });
    router.push("/books");
  }

  const sheetInfo = (wid: string): SheetInfo | undefined => {
    const s = sheets.find((x) => x.id === wid);
    return s ? { title: s.title, itemCount: s.itemCount, grade: s.grade, inTrash: false } : trashNames[wid];
  };
  const totalItems = themes.reduce((n, t) => n + (sheetInfo(t.worksheetId)?.itemCount ?? 0), 0);

  if (error && !loaded) return <p className="text-red-600">{error}</p>;
  if (!loaded) return <p className="text-gray-400">불러오는 중...</p>;

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/books" className="text-sm text-gray-500 hover:text-gray-700">
          &larr; 책 목록
        </Link>
        <span className="mr-auto" />
        <span className={`text-sm ${dirty ? "text-amber-700" : "text-emerald-700"}`} data-testid="save-state">
          {dirty ? "저장 안 됨" : msg}
        </span>
        <button onClick={save} disabled={!dirty} className="px-4 py-2 rounded-lg text-sm font-medium bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40">
          저장
        </button>
        <button onClick={() => openPrint("student")} disabled={!themes.length} className="px-4 py-2 rounded-lg text-sm border border-gray-300 hover:bg-gray-50 disabled:opacity-40">
          학생용 인쇄
        </button>
        <button onClick={() => openPrint("teacher")} disabled={!themes.length} className="px-4 py-2 rounded-lg text-sm bg-gray-800 text-white hover:bg-gray-900 disabled:opacity-40">
          선생님용 인쇄
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 grid md:grid-cols-2 gap-3">
        <label className="text-sm space-y-1">
          <span className="text-gray-600">책 이름(표지 제목)</span>
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            className="w-full border border-gray-300 rounded-lg px-3 py-2"
            aria-label="책 이름"
          />
        </label>
        <label className="text-sm space-y-1">
          <span className="text-gray-600">표지 한 줄 문구(선택)</span>
          <input
            value={tagline}
            onChange={(e) => {
              setTagline(e.target.value);
              setDirty(true);
            }}
            placeholder="예: 개념에서 기출까지 한 번에"
            className="w-full border border-gray-300 rounded-lg px-3 py-2"
            aria-label="표지 문구"
          />
        </label>
      </div>

      <div className="space-y-3">
        <div className="flex items-baseline gap-2">
          <h2 className="font-semibold text-gray-800">단원 순서</h2>
          <span className="text-xs text-gray-500">
            단원 {themes.length}개 · {totalItems}문제 (번호는 1번부터 책 끝까지 이어져요)
          </span>
        </div>
        {themes.map((t, i) => {
          const info = sheetInfo(t.worksheetId);
          return (
            <div key={t.key} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-3" data-testid="theme-row">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-16 text-sm font-bold text-emerald-800">Theme {i + 1}</span>
                <select
                  value={t.worksheetId}
                  onChange={(e) => patch(t.key, { worksheetId: e.target.value })}
                  className="flex-1 min-w-[200px] border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                  aria-label={`${i + 1}단원 학습지`}
                >
                  <option value="">학습지 고르기</option>
                  {info?.inTrash && <option value={t.worksheetId}>(휴지통) {info.title}</option>}
                  {sheets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.grade ? `[${s.grade}] ` : ""}
                      {s.title} · {s.itemCount}문제
                    </option>
                  ))}
                </select>
                <button onClick={() => move(i, -1)} disabled={i === 0} className="px-2 py-1 text-sm rounded border border-gray-200 disabled:opacity-30" aria-label="위로">
                  ↑
                </button>
                <button onClick={() => move(i, 1)} disabled={i === themes.length - 1} className="px-2 py-1 text-sm rounded border border-gray-200 disabled:opacity-30" aria-label="아래로">
                  ↓
                </button>
                <button onClick={() => change(themes.filter((x) => x.key !== t.key))} className="px-2 py-1 text-sm rounded text-gray-500 hover:text-red-600" aria-label="단원 빼기">
                  ✕
                </button>
              </div>
              {info?.inTrash && <p className="text-xs text-amber-700">이 학습지는 휴지통에 있어요. 30일이 지나면 지워져 책에서 빠지니 되살리거나 다른 학습지로 바꿔 주세요.</p>}
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <input
                  value={t.title}
                  onChange={(e) => patch(t.key, { title: e.target.value })}
                  placeholder={info?.title ? `단원 이름 (비우면 "${info.title}")` : "단원 이름"}
                  className="flex-1 min-w-[200px] border border-gray-300 rounded-lg px-2 py-1.5"
                  aria-label={`${i + 1}단원 이름`}
                />
                <label className="flex items-center gap-1 text-gray-600">
                  개념 쪽
                  <select value={t.conceptPages} onChange={(e) => patch(t.key, { conceptPages: Number(e.target.value) })} className="border border-gray-300 rounded px-1 py-1" aria-label={`${i + 1}단원 개념 쪽 수`}>
                    {Array.from({ length: MAX_CONCEPT_PAGES }, (_, k) => k + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}쪽
                      </option>
                    ))}
                  </select>
                </label>
                <button onClick={() => patch(t.key, { open: !t.open })} className="text-emerald-700 hover:underline">
                  {t.open ? "개념 글 닫기" : t.concept ? "개념 글 고치기" : "개념 글 쓰기"}
                </button>
              </div>
              {t.open && (
                <div className="space-y-1">
                  <textarea
                    value={t.concept}
                    onChange={(e) => patch(t.key, { concept: e.target.value.slice(0, MAX_CONCEPT_CHARS) })}
                    rows={8}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono"
                    placeholder={"# 곱셈 공식\n- $(a+b)^2 = a^2 + 2ab + b^2$\n- $(a-b)^2 = a^2 - 2ab + b^2$\n\n비워 두면 선생님 판서용 빈 쪽이 돼요."}
                    aria-label={`${i + 1}단원 개념 글`}
                  />
                  <p className="text-xs text-gray-500">
                    줄 앞에 <code># </code>는 큰 제목, <code>## </code>는 작은 제목, <code>- </code>는 점 목록, <code>1. </code>은 번호 목록이에요. 수식은 <code>$...$</code>로 감싸요.
                    글이 끝난 아래 공간은 필기 칸으로 남아요.
                  </p>
                </div>
              )}
            </div>
          );
        })}
        <button
          onClick={() => change([...themes, { key: keySeq++, worksheetId: "", title: "", concept: "", conceptPages: 1, open: false }])}
          disabled={themes.length >= MAX_THEMES}
          className="w-full py-3 rounded-xl border-2 border-dashed border-gray-300 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40"
        >
          + 단원 더하기
        </button>
        {sheets.length === 0 && <p className="text-sm text-gray-500">학습지가 없어요. 먼저 단원마다 학습지를 만들어 주세요(수업 준비 → 학습지).</p>}
      </div>

      <div className="pt-4 border-t border-gray-100">
        <button onClick={remove} className="text-sm text-gray-400 hover:text-red-600">
          이 책 지우기
        </button>
      </div>
    </div>
  );
}
