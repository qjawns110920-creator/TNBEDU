import { describe, expect, it } from "vitest";
import { activeNav, hideChrome, NAV_SECTIONS, visibleSections } from "@/components/layout/nav";

describe("교사용 메뉴 구조", () => {
  it("큰 메뉴는 수업 준비 · 수업 · 관리 순서", () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual(["수업 준비", "수업", "관리"]);
  });
  it("가장 길게 맞는 메뉴 하나가 켜진다", () => {
    expect(activeNav("/worksheets/new")?.item.label).toBe("학습지");
    expect(activeNav("/worksheets/new")?.section.label).toBe("수업 준비");
    expect(activeNav("/admin/status")?.item.label).toBe("현황판");
    expect(activeNav("/review")?.section.label).toBe("수업");
    expect(activeNav("/students/abc")?.item.label).toBe("학생 관리"); // 메뉴에 없는 학생 상세
    expect(activeNav("/")).toBeNull(); // 대시보드는 큰 메뉴 밖
    expect(activeNav("/worksheetsX")).toBeNull();
  });
  it("관리자 전용 메뉴는 담당 교사에게 안 보인다", () => {
    const manage = (role: string | null) => visibleSections(role).find((s) => s.key === "manage")!.items.map((i) => i.label);
    expect(manage("teacher")).toEqual(["반 편성", "학생 관리"]);
    expect(manage("admin")).toContain("데이터 백업");
  });
  it("로그인·응시·학부모 화면엔 메뉴가 없다", () => {
    expect(["/login", "/p/abc", "/r/tok"].every(hideChrome)).toBe(true);
    expect(hideChrome("/reports")).toBe(false);
  });
});
