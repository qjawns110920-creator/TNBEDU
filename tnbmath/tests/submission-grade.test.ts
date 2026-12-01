import { describe, expect, it, vi } from "vitest";

// 채점 모듈은 DB 모듈을 불러오지만, 여기서 쓰는 함수는 DB를 건드리지 않는다
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { buildMetas, reconstructResults, type AssignmentWithItems } from "@/lib/submission-grade";
import { isAnswerCorrect } from "@/lib/grading";

function assignmentOf(items: { id: string; number: number; answer: string; points: number; choicesCount: number | null }[]) {
  return {
    id: "a1",
    assessment: { type: "worksheet", subject: "math", worksheet: { items } },
  } as unknown as AssignmentWithItems;
}

describe("학습지 채점 메타", () => {
  const asg = assignmentOf([
    { id: "i1", number: 1, answer: "③", points: 2, choicesCount: 5 },
    { id: "i2", number: 2, answer: "12", points: 3, choicesCount: null },
  ]);

  it("문항 순서·정답·배점·객관식 여부를 그대로 옮긴다", () => {
    expect(buildMetas(asg)).toEqual([
      { refId: "i1", refType: "worksheet_item", label: "1번", order: 1, correct: "③", maxPoints: 2, writing: false, choice: true, explanation: null },
      { refId: "i2", refType: "worksheet_item", label: "2번", order: 2, correct: "12", maxPoints: 3, writing: false, choice: false, explanation: null },
    ]);
  });

  it("학습지가 없으면 빈 목록", () => {
    expect(buildMetas({ id: "a2", assessment: { type: "worksheet", worksheet: null } } as unknown as AssignmentWithItems)).toEqual([]);
  });

  it("번호 표기가 달라도 같은 답이면 정답(3 = ③), 빈 답은 오답", () => {
    expect(isAnswerCorrect("3", "③")).toBe(true);
    expect(isAnswerCorrect("(3)", "③")).toBe(true);
    expect(isAnswerCorrect("②", "③")).toBe(false);
    expect(isAnswerCorrect("", "12")).toBe(false);
  });

  it("저장된 답으로 결과를 다시 만들 때 틀린 문항만 해설 자리를 쓴다", () => {
    const results = reconstructResults(buildMetas(asg), [
      { refId: "i1", selected: "3", isCorrect: true, points: 2, feedback: null },
    ]);
    expect(results.map((r) => [r.label, r.selected, r.isCorrect, r.points])).toEqual([
      ["1번", "3", true, 2],
      ["2번", "", false, 0],
    ]);
  });
});
