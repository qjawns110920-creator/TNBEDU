import { describe, expect, it } from "vitest";
import { gradeLabel, markOf, summarizeMarks } from "@/lib/teacher-marks";

const metas = [
  { refId: "a", maxPoints: 30 },
  { refId: "b", maxPoints: 30 },
  { refId: "c", maxPoints: 40 },
];
const ans = (refId: string, isCorrect: boolean, needsReview = false) => ({ refId, isCorrect, points: 0, needsReview });

describe("선생님 터치 채점", () => {
  it("기록 없음·확인 전은 채점 안 한 문항", () => {
    expect(markOf(undefined)).toBeNull();
    expect(markOf(ans("a", false, true))).toBeNull();
    expect(markOf(ans("a", true))).toBe("O");
    expect(markOf(ans("a", false))).toBe("X");
  });
  it("채점한 만큼 점수, 다 하면 완료", () => {
    expect(summarizeMarks(metas, [ans("a", true), ans("b", false)])).toEqual({
      score: 30, totalPoints: 100, correctCount: 1, marked: 2, itemCount: 3, complete: false,
    });
    expect(summarizeMarks(metas, [ans("a", true), ans("b", false), ans("c", true)])).toMatchObject({ score: 70, complete: true });
    expect(summarizeMarks(metas, [ans("a", true), ans("b", false), ans("c", true, true)]).complete).toBe(false);
  });
  it("목록 칸 글자", () => {
    expect(gradeLabel(null)).toBe("채점");
    expect(gradeLabel({ status: "grading", score: 30, totalPoints: 100, marked: 2, itemCount: 3 })).toBe("채점 중 2/3");
    expect(gradeLabel({ status: "graded", score: 83, totalPoints: 100, itemCount: 3 })).toBe("83점");
    expect(gradeLabel({ status: "graded", score: 5, totalPoints: 8, itemCount: 8 })).toBe("5/8점");
  });
});
