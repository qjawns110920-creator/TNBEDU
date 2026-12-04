"use client";

// 즐겨찾는 문제 ★: 선생님마다 따로. useFavorites()로 내 ★ 목록을 한 번 불러와 여러 문제에 함께 쓴다.
import { useCallback, useEffect, useRef, useState } from "react";

export function useFavorites() {
  const [ids, setIds] = useState<Set<string>>(new Set());
  // 지금 ★ 상태(상태 바꾸기 함수 안에서 값을 정하면 나중에 실행될 수 있어 따로 둔다)
  const idsRef = useRef(ids);
  useEffect(() => {
    idsRef.current = ids;
  }, [ids]);
  useEffect(() => {
    fetch("/api/math-problems/favorites")
      .then((r) => (r.ok ? r.json() : { ids: [] }))
      .then((d) => setIds(new Set(d.ids ?? [])))
      .catch(() => {});
  }, []);
  const toggle = useCallback(async (problemId: string) => {
    const on = !idsRef.current.has(problemId);
    const next = new Set(idsRef.current);
    if (on) next.add(problemId);
    else next.delete(problemId);
    idsRef.current = next;
    setIds(next);
    const res = await fetch("/api/math-problems/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ problemId, on }),
    }).catch(() => null);
    if (!res?.ok) {
      // 실패하면 되돌린다
      setIds((prev) => {
        const n = new Set(prev);
        if (on) n.delete(problemId);
        else n.add(problemId);
        return n;
      });
      alert("즐겨찾기를 바꾸지 못했어요");
    }
  }, []);
  return { ids, toggle };
}

export default function FavoriteStar({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      aria-label={on ? "즐겨찾기 빼기" : "즐겨찾기에 넣기"}
      title={on ? "즐겨찾기에서 빼기" : "즐겨찾기에 넣기(내 ★만 보기로 모아 볼 수 있어요)"}
      className={`text-base leading-none px-0.5 ${on ? "text-amber-500" : "text-gray-300 hover:text-amber-400"}`}
    >
      {on ? "★" : "☆"}
    </button>
  );
}
