// 교사용 메뉴 구조(2026-12-04 원장님 결정): 위쪽 큰 메뉴 3개 + 왼쪽 세부 메뉴.
// 위쪽 메뉴(Header), 왼쪽 메뉴(Sidebar), 휴대폰 서랍 메뉴가 모두 이 목록 하나를 쓴다.

export interface NavItem {
  href: string;
  label: string;
  adminOnly?: boolean;
}
export interface NavSection {
  key: "prep" | "class" | "manage";
  label: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    key: "prep",
    label: "수업 준비",
    items: [
      { href: "/worksheets", label: "학습지" },
      { href: "/textbooks", label: "교재" },
      { href: "/books", label: "책 만들기" },
      { href: "/math-bank", label: "문제은행" },
      { href: "/videos", label: "영상 강의" },
      { href: "/math-types", label: "유형코드표" },
      { href: "/admin/tags", label: "문항 태그" },
    ],
  },
  {
    key: "class",
    label: "수업",
    items: [
      { href: "/lessons", label: "학생별 학습" },
      { href: "/assignments", label: "숙제 관리" },
      { href: "/review", label: "채점 확인" },
      { href: "/placement", label: "입학테스트" },
      { href: "/admin/status", label: "현황판" },
      { href: "/reports", label: "리포트" },
    ],
  },
  {
    key: "manage",
    label: "관리",
    items: [
      { href: "/classes", label: "반 편성" },
      { href: "/admin/students", label: "학생 관리" },
      { href: "/admin/users", label: "계정 관리", adminOnly: true },
      { href: "/admin/ai-usage", label: "AI 사용량", adminOnly: true },
      { href: "/admin/backup", label: "데이터 백업", adminOnly: true },
      { href: "/admin/bank-import", label: "문제 묶음 가져오기", adminOnly: true },
    ],
  },
];

// 메뉴에 없는 화면이 어느 메뉴에 속하는지(예: 학생 상세 → 학생 관리)
const EXTRA: { prefix: string; href: string }[] = [
  { prefix: "/students/", href: "/admin/students" },
  { prefix: "/admin/promotion", href: "/admin/students" },
];

export function visibleSections(role: string | null): NavSection[] {
  return NAV_SECTIONS.map((s) => ({ ...s, items: s.items.filter((i) => !i.adminOnly || role === "admin") })).filter(
    (s) => s.items.length > 0
  );
}

// 지금 화면에 켜질 메뉴: 가장 길게 맞는 주소 하나(/worksheets 와 /worksheets/new 처럼 겹칠 때)
export function activeNav(pathname: string): { section: NavSection; item: NavItem } | null {
  const extra = EXTRA.find((e) => pathname.startsWith(e.prefix));
  const path = extra ? extra.href : pathname;
  let best: { section: NavSection; item: NavItem } | null = null;
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (path === item.href || path.startsWith(item.href + "/")) {
        if (!best || item.href.length > best.item.href.length) best = { section, item };
      }
    }
  }
  return best;
}

// 메뉴를 숨기는 화면(로그인, 입학테스트 응시, 학부모 리포트)
export function hideChrome(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/p/") || pathname.startsWith("/r/");
}
