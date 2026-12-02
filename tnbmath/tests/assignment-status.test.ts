import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ prisma: {} }));
import { parseTargets, progressOf } from "@/lib/assignment-status";

const students = [
  { id: "a", name: "가" },
  { id: "b", name: "나" },
  { id: "c", name: "다" },
];

describe("숙제 진행 현황", () => {
  it("반 전체 숙제: 안 낸 학생과 낸 학생 평균 정답률", () => {
    const p = progressOf({
      students,
      targetIds: null,
      submissions: [
        { studentId: "a", score: 8, totalPoints: 10 },
        { studentId: "b", score: 5, totalPoints: 10 },
      ],
    });
    expect(p).toEqual({ total: 3, submittedCount: 2, missing: [{ id: "c", name: "다" }], avgRate: 65 });
  });

  it("지정 학생 숙제는 대상만 센다", () => {
    const p = progressOf({ students, targetIds: ["b", "c"], submissions: [{ studentId: "a", score: 10, totalPoints: 10 }] });
    expect(p.total).toBe(2);
    expect(p.missing.map((s) => s.id)).toEqual(["b", "c"]);
    expect(p.avgRate).toBeNull();
  });

  it("같은 학생이 여러 번 냈으면 처음 것(최근 제출)만 센다", () => {
    const p = progressOf({
      students,
      targetIds: ["a"],
      submissions: [
        { studentId: "a", score: 10, totalPoints: 10 },
        { studentId: "a", score: 0, totalPoints: 10 },
      ],
    });
    expect(p.avgRate).toBe(100);
  });

  it("대상 학생 목록 읽기", () => {
    expect(parseTargets(null)).toBeNull();
    expect(parseTargets("[]")).toBeNull();
    expect(parseTargets('["a"]')).toEqual(["a"]);
    expect(parseTargets("깨진값")).toBeNull();
  });
});
