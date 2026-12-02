"use client";

// 대시보드 "오늘 할 일": 확인할 주관식 답, 마감 지난 숙제를 안 낸 학생(알림 보내기), 곧 마감인 숙제
import { useEffect, useState } from "react";
import Link from "next/link";

interface Mini {
  id: string;
  name: string;
}
interface Row {
  id: string;
  title: string;
  className: string;
  dueAt: string | null;
  total: number;
  submittedCount: number;
  missing: Mini[];
}
interface Today {
  reviewCount: number;
  overdue: Row[];
  dueSoon: Row[];
}

function dueText(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function TodayPanel() {
  const [data, setData] = useState<Today | null>(null);
  const [sent, setSent] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch("/api/teacher/today")
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);

  async function remind(r: Row) {
    if (!confirm(`${r.className} · ${r.title}\n안 낸 학생 ${r.missing.length}명에게 알림을 보낼까요?`)) return;
    const res = await fetch("/api/teacher/remind", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentIds: r.missing.map((m) => m.id),
        title: "숙제 제출 안내",
        body: `'${r.title}' 숙제 마감이 지났어요. 지금 제출해 주세요.`,
      }),
    });
    const d = await res.json().catch(() => ({}));
    setSent((s) => ({ ...s, [r.id]: res.ok ? `${d.sent ?? r.missing.length}명에게 보냈어요` : d.error || "보내지 못했어요" }));
  }

  if (!data) return null;
  const nothing = data.reviewCount === 0 && data.overdue.length === 0 && data.dueSoon.length === 0;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
      <h3 className="text-lg font-semibold text-gray-800">오늘 할 일</h3>
      {nothing && <p className="text-sm text-gray-500">처리할 일이 없어요. 마감 지난 숙제는 모두 제출됐고 확인할 답도 없어요.</p>}

      {data.reviewCount > 0 && (
        <div className="flex items-center gap-3 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
          <span className="text-sm text-amber-900">
            자동으로 판단하지 못한 주관식 답 <b>{data.reviewCount}개</b>가 선생님 확인을 기다려요.
          </span>
          <Link href="/review" className="ml-auto shrink-0 px-3 py-1.5 text-sm rounded-lg bg-amber-600 text-white hover:bg-amber-700">
            확인하기
          </Link>
        </div>
      )}

      {data.overdue.length > 0 && (
        <div>
          <p className="text-sm font-medium text-gray-700 mb-2">마감 지난 숙제 · 안 낸 학생</p>
          <ul className="space-y-2">
            {data.overdue.map((r) => (
              <li key={r.id} className="border border-red-100 bg-red-50/50 rounded-lg px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-gray-800">
                    {r.className} · {r.title}
                  </span>
                  <span className="text-xs text-gray-500">마감 {dueText(r.dueAt)}</span>
                  <span className="text-xs text-gray-600">
                    제출 {r.submittedCount}/{r.total}
                  </span>
                  {sent[r.id] ? (
                    <span className="ml-auto text-xs text-emerald-700">{sent[r.id]}</span>
                  ) : (
                    <button
                      onClick={() => remind(r)}
                      className="ml-auto text-xs px-3 py-1.5 rounded-lg bg-[#245B3E] text-white hover:opacity-90"
                    >
                      안 낸 {r.missing.length}명에게 알림
                    </button>
                  )}
                </div>
                <p className="text-xs text-red-600 mt-1">{r.missing.map((m) => m.name).join(", ")}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.dueSoon.length > 0 && (
        <div>
          <p className="text-sm font-medium text-gray-700 mb-2">곧 마감 (2일 안)</p>
          <ul className="space-y-1.5">
            {data.dueSoon.map((r) => {
              const pct = r.total ? Math.round((r.submittedCount / r.total) * 100) : 0;
              return (
                <li key={r.id} className="flex items-center gap-3 text-sm">
                  <span className="min-w-0 truncate text-gray-800">
                    {r.className} · {r.title}
                  </span>
                  <span className="text-xs text-gray-500 shrink-0">마감 {dueText(r.dueAt)}</span>
                  <div className="ml-auto flex items-center gap-2 shrink-0">
                    <div className="w-24 h-2 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
                      <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs text-gray-600 w-14 text-right">
                      {r.submittedCount}/{r.total}명
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
