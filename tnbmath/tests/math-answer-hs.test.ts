import { describe, expect, it } from "vitest";
import { gradeFreeAnswer } from "@/lib/math-answer";

// 고등 답: 삼각함수·로그·자연상수 e 값 계산 채점
const g = gradeFreeAnswer;

describe("고등 함수 채점", () => {
  it("로그: 밑 쓰는 여러 모양", () => {
    expect(g("3", "\\log_{2}8")).toBe("correct");
    expect(g("log_2 8", "3")).toBe("correct");
    expect(g("log₂8", "3")).toBe("correct");
    expect(g("log_2(8)", "3")).toBe("correct");
    expect(g("log2 8", "3")).toBe("correct");
    expect(g("2log_2 3", "\\log_{2}9")).toBe("correct");
    expect(g("log100", "2")).toBe("correct");
    expect(g("log_2 3", "\\log_{3}2")).toBe("wrong");
  });
  it("ln·e", () => {
    expect(g("2ln2", "\\ln 4")).toBe("correct");
    expect(g("e^2", "e^{2}")).toBe("correct");
    expect(g("1/e", "e^{-1}")).toBe("correct");
    expect(g("ln e", "1")).toBe("correct");
    expect(g("2e", "e+e")).toBe("correct");
    expect(g("e^2", "e^3")).toBe("wrong");
  });
  it("삼각함수 값", () => {
    expect(g("1/2", "\\sin\\frac{\\pi}{6}")).toBe("correct");
    expect(g("sin(π/6)", "1/2")).toBe("correct");
    expect(g("√3/2", "\\cos\\frac{\\pi}{6}")).toBe("correct");
    expect(g("tan(π/4)", "1")).toBe("correct");
    expect(g("sin30°", "1/2")).toBe("correct");
    expect(g("-√2/2", "\\sin\\frac{5\\pi}{4}")).toBe("correct");
    expect(g("1/2", "\\cos\\frac{\\pi}{6}")).toBe("wrong");
  });
  it("삼각함수 식(문자 포함)", () => {
    expect(g("2sinxcosx", "\\sin 2x")).toBe("correct");
    expect(g("sin^2x+cos^2x", "1")).toBe("correct");
    expect(g("sin²x", "1-cos^2x")).toBe("correct");
    expect(g("sin2x", "2sinx")).toBe("wrong");
    expect(g("cos x", "\\sin x")).toBe("wrong");
  });
  it("미분 결과 같은 보통 식", () => {
    expect(g("e^x(x+1)", "xe^{x}+e^{x}")).toBe("correct");
    expect(g("1/x", "\\frac{1}{x}")).toBe("correct");
    expect(g("2x·ln2", "2x\\ln 2")).toBe("correct");
  });
  it("계산 못 하는 것은 선생님 확인", () => {
    expect(g("∞", "∞")).toBe("correct");
    expect(g("lim_(x→0)x", "0")).toBe("review");
    expect(g("x", "y")).toBe("wrong");
  });
});

// 사진 읽기·정답지에서 온 LaTeX → 학생이 치는 모양
import { answerText } from "@/lib/math-answer";
describe("고등 LaTeX → 손으로 치는 모양", () => {
  it.each([
    ["\\log_{2}8", "log₂8"],
    ["\\log_2 3", "log₂3"],
    ["2\\log_{3}5", "2log₃5"],
    ["\\log_{a}b", "log_(a)b"],
    ["\\ln 2", "ln2"],
    ["\\sin x", "sin x"],
    ["\\sin\\frac{\\pi}{6}", "sin(π/6)"],
    ["\\sin\\left(\\frac{\\pi}{6}\\right)", "sin(π/6)"],
    ["\\cos^{2}x", "cos²x"],
    ["e^{2x}", "e^(2x)"],
    ["e^{-1}", "e^-1"],
    ["\\sqrt[3]{2}", "2^(1/3)"],
    ["\\frac{1+\\sqrt{5}}{2}", "(1+√5)/2"],
    ["\\infty", "∞"],
    ["\\mathrm{e}^{2}", "e²"],
  ])("%s → %s", (raw, out) => {
    expect(answerText(raw)).toBe(out);
  });
  it("바꾼 모양도 원래 값과 같게 채점", () => {
    for (const raw of ["\\log_{2}8", "2\\log_{3}5", "\\ln 2", "\\sin\\left(\\frac{\\pi}{6}\\right)", "e^{2x}", "\\sqrt[3]{2}", "\\frac{1+\\sqrt{5}}{2}", "\\cos^{2}x", "e^{-1}"])
      expect(gradeFreeAnswer(answerText(raw), raw)).toBe("correct");
  });
});
