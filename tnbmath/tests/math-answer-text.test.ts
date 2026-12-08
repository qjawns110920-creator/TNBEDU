import { describe, expect, it } from "vitest";
import { answerText, gradeFreeAnswer } from "@/lib/math-answer";
import { answerView } from "@/lib/math-answer-view";

// 원장님 화면: 64\picm^2, \frac{256}{9}cm^2 처럼 입력 칸에 명령어가 보이던 정답
describe("입력 칸 정답: 손으로 치는 모양", () => {
  it.each([
    ["64\\pi\\text{cm}^2", "64πcm²"],
    ["64\\picm^2", "64πcm²"], // 예전에 깨져 저장된 값도 살림
    ["\\frac{256}{9}\\text{cm}^2", "256/9cm²"],
    ["\\frac{256}{9}cm^2", "256/9cm²"],
    ["$\\dfrac{3}{2}$", "3/2"],
    ["-\\frac{1}{2}", "-1/2"],
    ["\\frac{x+1}{2}", "(x+1)/2"],
    ["\\frac{\\sqrt{3}}{3}", "√3/3"],
    ["2\\sqrt{3}", "2√3"],
    ["\\sqrt{x+1}", "√(x+1)"],
    ["4\\sqrt{3}\\pi", "4√3π"],
    ["x^{2}+2x", "x²+2x"],
    ["x \\le 3", "x ≤ 3"],
    ["30^\\circ", "30°"],
    ["250\\text{m}", "250m"],
    ["③", "③"],
    ["ㄱ, ㄴ", "ㄱ, ㄴ"],
    ["x=1 또는 x=3", "x=1 또는 x=3"],
    ["12", "12"],
    ["8/3cm", "8/3cm"],
    ["\\frac{8}{3}\\text{cm}", "8/3cm"],
  ])("%s → %s", (raw, out) => {
    expect(answerText(raw)).toBe(out);
  });
  it("바꿀 수 없는 수식은 그대로", () => {
    expect(answerText("\\begin{cases} x=1 \\\\ y=2 \\end{cases}")).toContain("\\begin{cases}");
  });
});

describe("채점: 손으로 친 모양으로 저장된 정답", () => {
  it.each([
    ["64πcm²", "64π"],
    ["64πcm²", "64pi"],
    ["256/9cm²", "256/9"],
    ["256/9cm²", "256/9cm²"],
    ["2√3", "√12"],
    ["(x+1)/2", "x/2+1/2"],
  ])("정답 %s · 학생 %s → 정답", (ans, stu) => {
    expect(gradeFreeAnswer(stu, ans)).toBe("correct");
  });
});

describe("화면·인쇄에 보이는 정답", () => {
  it.each([
    ["\\frac{256}{9}cm^2", "$\\dfrac{256}{9}$cm²"], // 해설과 같은 크기
    ["8/3cm", "$\\dfrac{8}{3}$cm"],
    ["\\frac{8}{3}\\text{cm}", "$\\dfrac{8}{3}$cm"],
    ["\\frac{\\sqrt{3}}{3}", "$\\dfrac{\\sqrt{3}}{3}$"],
    ["64\\picm^2", "$64\\pi $cm²"],
    ["2\\sqrt{3}", "$2\\sqrt{3}$"],
    ["③", "③"],
    ["x=1 또는 x=3", "x=1 또는 x=3"],
    ["", ""],
  ])("%s → %s", (raw, out) => {
    expect(answerView(raw)).toBe(out);
  });
  it("못 바꾸는 수식은 원래 글", () => {
    const c = "$\\begin{cases} x=1 \\\\ y=2 \\end{cases}$";
    expect(answerView(c)).toBe(c);
  });
});
