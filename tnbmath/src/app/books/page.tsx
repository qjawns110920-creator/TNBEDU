"use client";

// 책 만들기 목록: 학습지 여러 개를 단원으로 묶은 "책"들. 새 책을 만들고 고르면 편집 화면으로 간다.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface BookRow {
  id: string;
  title: string;
  themeCount: number;
  updatedAt: string;
}

export default function BooksPage() {
  const router = useRouter();
  const [books, setBooks] = useState<BookRow[] | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/books")
      .then((r) => r.json())
      .then((d) => setBooks(d.books ?? []))
      .catch(() => setBooks([]));
  }, []);

  async function create() {
    if (!title.trim()) return setError("책 이름을 적어 주세요");
    setBusy(true);
    setError("");
    const res = await fetch("/api/books", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || "만들지 못했어요");
    router.push(`/books/${d.book.id}`);
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">책 만들기</h1>
        <p className="text-sm text-gray-500 mt-1">
          단원마다 만들어 둔 학습지를 순서대로 묶어 <b>표지 · 목차 · 개념 쪽 · Practice 간지 · 문제</b>가 있는 책 한 권을 PDF로 뽑아요. 문항 번호는
          책 전체로 이어지고, 선생님용에는 맨 뒤에 정답과 해설이 붙어요.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex flex-wrap gap-2 items-center">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && create()}
          placeholder="새 책 이름 (예: 고1 수학 시즌1)"
          className="flex-1 min-w-[220px] border border-gray-300 rounded-lg px-3 py-2 text-sm"
          aria-label="새 책 이름"
        />
        <button onClick={create} disabled={busy} className="px-4 py-2 bg-emerald-700 text-white rounded-lg text-sm font-medium hover:bg-emerald-800 disabled:opacity-50">
          + 새 책 만들기
        </button>
        {error && <p className="w-full text-sm text-red-600">{error}</p>}
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm divide-y divide-gray-100">
        {books === null && <p className="p-5 text-sm text-gray-400">불러오는 중...</p>}
        {books?.length === 0 && <p className="p-5 text-sm text-gray-500">아직 만든 책이 없어요. 위에서 이름을 적고 새 책을 만드세요.</p>}
        {books?.map((b) => (
          <Link key={b.id} href={`/books/${b.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-gray-50">
            <span className="font-medium text-gray-800 flex-1">{b.title}</span>
            <span className="text-xs text-gray-500">단원 {b.themeCount}개</span>
            <span className="text-xs text-gray-400">{new Date(b.updatedAt).toLocaleDateString("ko-KR")}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
