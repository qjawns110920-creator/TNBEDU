"use client";

// 맨 위 막대: 로고(→ 대시보드) · 큰 메뉴 3개(수업 준비 · 수업 · 관리) · 계정.
// 휴대폰에서는 큰 메뉴 대신 ☰ 버튼으로 왼쪽 서랍 메뉴를 연다.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { activeNav, hideChrome, visibleSections } from "./nav";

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
    if (hideChrome(pathname)) return;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setMe(d.user));
  }, [pathname]);

  // 로그인·입학테스트 응시 화면에는 메뉴를 보이지 않는다(응시자가 다른 화면으로 못 가게)
  if (hideChrome(pathname)) return null;

  const active = activeNav(pathname);
  const sections = visibleSections(me?.role ?? null);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="bg-white border-b border-gray-200 sticky top-0 z-30 print:hidden">
      <div className="h-14 md:h-16 px-3 md:px-6 flex items-center gap-3 md:gap-8">
        <button
          onClick={() => window.dispatchEvent(new Event("nav:open"))}
          className="md:hidden p-2 rounded-lg text-gray-700 hover:bg-gray-100 text-xl leading-none"
          aria-label="메뉴 열기"
        >
          ☰
        </button>
        <Link href="/" className="flex items-center gap-2 shrink-0" title="대시보드(오늘 할 일)">
          <span className="w-8 h-8 rounded-full bg-[#1B3627] text-white text-[11px] font-bold flex items-center justify-center">T&amp;B</span>
          <span className="font-bold text-gray-800">TNBMath</span>
        </Link>
        <nav className="hidden md:flex items-stretch self-stretch gap-1" aria-label="큰 메뉴">
          {sections.map((s) => {
            const on = active?.section.key === s.key;
            return (
              <Link
                key={s.key}
                href={s.items[0].href}
                aria-current={on ? "page" : undefined}
                className={`px-4 flex items-center text-[15px] border-b-2 transition-colors ${
                  on ? "border-emerald-700 text-emerald-800 font-bold" : "border-transparent text-gray-600 hover:text-gray-900"
                }`}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:gap-3 shrink-0">
          {me && (
            <>
              <span className="hidden sm:inline text-sm text-gray-700">
                <span className="font-medium">{me.username}</span>
                <span className="text-xs text-gray-400 ml-1">({me.role === "admin" ? "관리자" : "담당자"})</span>
              </span>
              <button onClick={handleLogout} className="text-sm px-3 py-1.5 border border-gray-200 hover:bg-gray-50 rounded-lg text-gray-700">
                로그아웃
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
