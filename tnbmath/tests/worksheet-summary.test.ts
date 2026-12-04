import { describe, expect, it } from "vitest";
import {
  daysLeftInTrash,
  difficultyLabel,
  isCategory,
  schoolLevelOf,
  shortDate,
  unitRange,
  worksheetSummary,
} from "@/lib/worksheet-summary";

const p = (difficulty: string | null, typeCode: string | null, unitName: string | null) => ({ difficulty, typeCode, unitName });

describe("학습지 요약 줄", () => {
  it("난이도: 하나면 그대로, 섞이면 범위", () => {
    expect(difficultyLabel([p("중", null, null), p("중", null, null)])).toBe("중");
    expect(difficultyLabel([p("상", null, null), p("하", null, null), p("중", null, null)])).toBe("하~상");
    expect(difficultyLabel([p(null, null, null)])).toBeNull();
  });
  it("단원: 유형코드 순서로 처음 ~ 끝(10이 9보다 뒤)", () => {
    const list = [p(null, "M2-2-10-01", "닮은 도형"), p(null, "M2-2-09-03", "삼각형의 성질"), p(null, "M2-2-10-04", "닮은 도형")];
    expect(unitRange(list)).toBe("삼각형의 성질 ~ 닮은 도형");
    expect(unitRange([p(null, "A", "닮은 도형")])).toBe("닮은 도형");
    expect(unitRange([p(null, null, "가"), p(null, null, "나")])).toBe("가 ~ 나"); // 코드 없으면 담은 순서
    expect(unitRange([])).toBeNull();
  });
  it("모아서 한 줄", () => {
    expect(worksheetSummary(15, [p("중", "M1", "닮은 도형"), p("중", "M2", "무게중심")])).toBe("15문제 | 중 | 닮은 도형 ~ 무게중심");
    expect(worksheetSummary(3, [])).toBe("3문제"); // 종이 정답키 학습지
  });
});

describe("분류·학년·날짜", () => {
  it("분류는 정해진 목록만", () => {
    expect(isCategory("내신대비")).toBe(true);
    expect(isCategory("기타")).toBe(false);
  });
  it("학년 → 초·중·고", () => {
    expect(schoolLevelOf("중2")).toBe("중");
    expect(schoolLevelOf("고3")).toBe("고");
    expect(schoolLevelOf(null)).toBeNull();
    expect(schoolLevelOf("재수")).toBeNull();
  });
  it("날짜는 한국 날짜 26.12.04", () => {
    expect(shortDate("2026-12-03T16:00:00Z")).toBe("26.12.04"); // 한국 4일 새벽 1시
  });
  it("휴지통 남은 날", () => {
    const now = new Date("2026-12-04T00:00:00Z");
    expect(daysLeftInTrash("2026-12-04T00:00:00Z", now)).toBe(30);
    expect(daysLeftInTrash("2026-11-04T12:00:00Z", now)).toBe(1);
    expect(daysLeftInTrash("2026-10-01T00:00:00Z", now)).toBe(0);
  });
});
