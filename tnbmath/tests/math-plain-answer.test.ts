import { describe, expect, it } from "vitest";
import { gradeFreeAnswer, plainAnswer } from "@/lib/math-answer";
import { fitAnswer, parsePrintedAnswers, matchPrinted } from "@/lib/math-answer-fill";

describe("정답에 섞인 글자용 LaTeX 걷어 내기(원장님 사진: 250\\text{m})", () => {
  it("단위·각도·퍼센트·빈칸 명령", () => {
    expect(plainAnswer("250\\text{m}")).toBe("250m");
    expect(plainAnswer("$250\\,\\mathrm{m}$")).toBe("250m");
    expect(plainAnswer("60\\text{cm}^2")).toBe("60cm²");
    expect(plainAnswer("8\\,\\text{cm}^{3}")).toBe("8cm³");
    expect(plainAnswer("30^\\circ")).toBe("30°");
    expect(plainAnswer("25\\%")).toBe("25%");
    expect(plainAnswer("x=4,\\ y=6")).toBe("x=4, y=6");
    expect(plainAnswer("\\text{24 개}")).toBe("24개");
  });
  it("수식은 그대로", () => {
    expect(plainAnswer("\\frac{1}{2}")).toBe("\\frac{1}{2}");
    expect(plainAnswer("x^2+1")).toBe("x^2+1");
    expect(plainAnswer("2\\sqrt{3}")).toBe("2\\sqrt{3}");
  });
  it("이미 저장된 \\text 정답도 학생 답을 맞게 채점", () => {
    expect(gradeFreeAnswer("250m", "250\\text{m}")).toBe("correct");
    expect(gradeFreeAnswer("250", "250\\text{m}")).toBe("correct");
    expect(gradeFreeAnswer("60cm^2", "60\\text{cm}^2")).toBe("correct");
    expect(gradeFreeAnswer("300m", "250\\text{m}")).toBe("wrong");
  });
  it("정답지에서 넣을 때 깔끔하게", () => {
    expect(fitAnswer("250\\text{m}", "실제 거리는 몇 m인지 구하시오.")).toBe("250m");
    const m = matchPrinted([{ key: "a", number: 6, problemLatex: "몇 m인지 구하시오." }], parsePrintedAnswers([{ number: 6, answer: "250\\text{m}" }]));
    expect(m.get("a")?.answer).toBe("250m");
  });
});

describe("입력칸: 이미 저장된 250\\text{m}도 깨끗하게 보이기", () => {
  it("학습지 만들기 정답 칸(주관식)은 걷어 내고, 객관식은 그대로", async () => {
    const { answerFromStoredValue, normalizeAnswer } = await import("@/lib/math-worksheet");
    expect(answerFromStoredValue("250\\text{m}", null, "몇 m인가?")).toBe("250m");
    expect(normalizeAnswer("$60\\,\\text{cm}^2$", null)).toBe("60cm²");
    expect(normalizeAnswer("\\frac{3}{2}", null)).toBe("\\frac{3}{2}"); // 분수는 예전 표기 그대로
    expect(normalizeAnswer("③", 5)).toBe("③");
    expect(normalizeAnswer("3번", 5)).toBe("③");
  });
});
