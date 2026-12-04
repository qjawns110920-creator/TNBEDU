"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const pageTitles: Record<string, string> = {
  "/": "대시보드",
  "/math-bank": "문제은행",
  "/worksheets": "학습지",
  "/assignments": "숙제 관리",
  "/placement": "입학테스트",
  "/reports": "리포트",
  "/admin/status": "현황판",
  "/classes": "반 편성",
  "/admin/students": "학생 관리",
  "/videos": "영상 강의",
  "/math-types": "유형코드표",
  "/admin/tags": "문항 태그",
  "/admin/users": "계정 관리",
  "/admin/ai-usage": "AI 사용량",
  "/admin/backup": "데이터 백업",
  "/review": "채점 확인",
};

interface Me {
  id: string;
  username: string;
  role: "admin" | "teacher";
}

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    if (pathname === "/login" || pathname.startsWith("/p/") || pathname.startsWith("/r/")) return;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setMe(d.user));
  }, [pathname]);

  // 로그인·입학테스트 응시 화면에는 메뉴를 보이지 않는다(응시자가 다른 화면으로 못 가게)
  if (pathname === "/login" || pathname.startsWith("/p/") || pathname.startsWith("/r/")) return null;

  const title =
    pageTitles[pathname] ||
    (pathname.startsWith("/worksheets/") ? "학습지" : "") ||
    (pathname.startsWith("/students/") ? "학생 상세" : "") ||
    (pathname.startsWith("/assignments/") ? "숙제 관리" : "") ||
    (pathname.startsWith("/placement/") ? "입학테스트" : "") ||
    "TNBMath";

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="bg-white border-b border-gray-200 px-4 md:px-8 py-3 md:py-4 sticky top-0 z-30 md:static print:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => window.dispatchEvent(new Event("nav:open"))}
            className="md:hidden -ml-1 p-2 rounded-lg text-gray-700 hover:bg-gray-100 text-xl leading-none"
            aria-label="메뉴 열기"
          >
            ☰
          </button>
          <h2 className="text-lg md:text-2xl font-bold text-gray-800 truncate">{title}</h2>
        </div>
        <div className="flex items-center gap-2 md:gap-4 shrink-0">
          <span className="hidden md:inline text-sm text-gray-500">
            {new Date().toLocaleDateString("ko-KR", {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </span>
          {me && (
            <>
              <span className="hidden sm:inline text-sm text-gray-700">
                <span className="font-medium">{me.username}</span>
                <span className="text-xs text-gray-400 ml-1">
                  ({me.role === "admin" ? "관리자" : "담당자"})
                </span>
              </span>
              <button
                onClick={handleLogout}
                className="text-sm px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded-lg text-gray-700"
              >
                로그아웃
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
