"use client";

// 왼쪽 세부 메뉴: 컴퓨터에서는 지금 큰 메뉴(수업 준비·수업·관리)의 세부 메뉴만 보인다.
// 대시보드처럼 큰 메뉴에 속하지 않는 화면과 휴대폰 서랍에서는 전체를 묶음별로 보인다.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { activeNav, hideChrome, visibleSections, type NavSection } from "./nav";

export default function Sidebar() {
  const pathname = usePathname();
  const [role, setRole] = useState<string | null>(null);
  // 휴대폰: 메뉴를 서랍처럼 열고 닫는다(머리글의 ☰ 버튼)
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);

  useEffect(() => {
    const onOpen = () => {
      setOpenedAt(pathname);
      setOpen(true);
    };
    window.addEventListener("nav:open", onOpen);
    return () => window.removeEventListener("nav:open", onOpen);
  }, [pathname]);
  // 다른 화면으로 가면 닫는다
  const drawerOpen = open && openedAt === pathname;

  useEffect(() => {
    if (hideChrome(pathname)) return;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setRole(d.user?.role ?? null));
  }, [pathname]);

  if (hideChrome(pathname)) return null;

  const sections = visibleSections(role);
  const active = activeNav(pathname);
  const current = active ? sections.find((s) => s.key === active.section.key) : undefined;

  const itemLink = (href: string, label: string) => {
    const on = href === "/" ? pathname === "/" : active?.item.href === href;
    return (
      <li key={href}>
        <Link
          href={href}
          onClick={() => setOpen(false)}
          aria-current={on ? "page" : undefined}
          className={`block px-4 py-2.5 rounded-lg text-sm transition-colors ${
            on ? "bg-emerald-50 text-emerald-800 font-bold" : "text-gray-700 hover:bg-gray-50"
          }`}
        >
          {label}
        </Link>
      </li>
    );
  };
  const group = (s: NavSection, showTitle: boolean) => (
    <div key={s.key} className="pt-1">
      {showTitle && <p className="px-4 pt-3 pb-1 text-xs font-bold text-emerald-800">{s.label}</p>}
      <ul className="space-y-0.5">{s.items.map((i) => itemLink(i.href, i.label))}</ul>
    </div>
  );

  return (
    <>
      {/* 컴퓨터: 지금 큰 메뉴의 세부 메뉴 */}
      <aside className="hidden md:block w-52 shrink-0 bg-white border-r border-gray-200 print:hidden">
        <nav className="sticky top-16 p-3 space-y-1" aria-label="세부 메뉴">
          {current ? (
            group(current, false)
          ) : (
            <>
              <ul>{itemLink("/", "대시보드")}</ul>
              {sections.map((s) => group(s, true))}
            </>
          )}
        </nav>
      </aside>

      {/* 휴대폰: ☰ 로 여는 서랍(전체 메뉴) */}
      {drawerOpen && <div className="md:hidden fixed inset-0 bg-black/40 z-40" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        className={`md:hidden w-64 bg-white fixed inset-y-0 left-0 z-50 overflow-y-auto transition-transform print:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full invisible"
        }`}
      >
        <div className="h-14 px-4 border-b border-gray-200 flex items-center justify-between">
          <span className="font-bold text-gray-800">TNBMath</span>
          <button onClick={() => setOpen(false)} className="text-gray-500 hover:text-gray-900 text-xl leading-none p-1" aria-label="메뉴 닫기">
            ✕
          </button>
        </div>
        <nav className="p-3 space-y-1" aria-label="전체 메뉴">
          <ul>{itemLink("/", "대시보드")}</ul>
          {sections.map((s) => group(s, true))}
        </nav>
      </aside>
    </>
  );
}
