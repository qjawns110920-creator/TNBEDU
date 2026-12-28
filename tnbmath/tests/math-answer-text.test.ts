import { describe, expect, it } from "vitest";
import { answerText, gradeFreeAnswer, repairStoredAnswer } from "@/lib/math-answer";
import { answerDisplay } from "@/lib/math-preview";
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

// 교재 정답: 글과 수식이 섞이면 $…$ 조각마다 바꾼다(맨 앞·뒤 $만 떨어져 \{ 가 그대로 보이던 문제)
describe("글과 수식이 섞인 정답", () => {
  it.each([
    ["정의역 $\\{x|x\\ge -3\\}$, 치역 $\\{y|y\\le 0\\}$", "정의역 {x|x≥ -3}, 치역 {y|y≤ 0}"],
    ["$x=2$ 또는 $x=3$", "x=2 또는 x=3"],
    ["$0.25$, 유한소수", "0.25, 유한소수"],
    ["정의역 \\{-1,0,1\\}", "정의역 {-1,0,1}"],
    ["0.666\\cdots , 무한소수", "0.666⋯ , 무한소수"],
    ["$3\\in A$, $4\\notin A$", "3∈ A, 4∉ A"],
    ["$\\overline{AB}$=$\\overline{CA}$인 이등변삼각형", "A̅B̅=C̅A̅인 이등변삼각형"],
  ])("%s → %s", (raw, want) => {
    expect(answerText(raw)).toBe(want);
  });
  it("수식 하나뿐인 답은 예전 그대로", () => {
    expect(answerText("$\\{1,3\\}$")).toBe("\\{1,3\\}");
    expect(answerText("$\\frac{1}{2}$")).toBe("1/2");
  });
});

// 예전에 짝이 깨진 채 저장된 정답(맨 앞·뒤 $만 빠짐): 화면은 짝을 되붙이고, 채점은 손으로 치는 모양과 맞춘다
describe("짝이 깨져 저장된 정답 살리기", () => {
  it.each([
    ["정의역 $\\{x|x≥ -3\\}$, 치역 $\\{y|y≤ 0\\}", "정의역 {x|x≥ -3}, 치역 {y|y≤ 0}"],
    ["x=2$ 또는 $x=3", "x=2 또는 x=3"],
    ["0.25$, 유한소수", "0.25, 유한소수"],
    ["3∈ A$, $4∉ A", "3∈ A, 4∉ A"],
  ])("%s → %s", (raw, want) => {
    expect(repairStoredAnswer(raw)).toBe(want);
  });
  it("화면: $ 짝을 되붙인다", () => {
    expect(answerDisplay("정의역 $\\{x|x≥ -3\\}$, 치역 $\\{y|y≤ 0\\}")).toBe("정의역 $\\{x|x≥ -3\\}$, 치역 $\\{y|y≤ 0\\}$");
    expect(answerDisplay("x=2$ 또는 $x=3")).toBe("$x=2$ 또는 $x=3$");
    expect(answerDisplay("$\\frac{1}{2}$")).toBe("$\\frac{1}{2}$");
  });
  it("채점: 학생이 손으로 친 답이 맞으면 정답", () => {
    expect(gradeFreeAnswer("x=2 또는 x=3", "x=2$ 또는 $x=3")).toBe("correct");
    expect(gradeFreeAnswer("0.25, 유한소수", "0.25$, 유한소수")).toBe("correct");
  });
});

describe("한글과 \\{ \\}가 섞여 $ 없이 저장된 정답", () => {
  it("화면·채점 모두 { }로", () => {
    expect(answerDisplay("정의역 \\{x|x≥ −3\\}, 치역 \\{y|y≤ 0\\}")).toBe("정의역 {x|x≥ −3}, 치역 {y|y≤ 0}");
    expect(repairStoredAnswer("정의역 \\{0,1,2\\}")).toBe("정의역 {0,1,2}");
  });
});

describe("두 번 거쳐도 같은 답(가져오기·저장에서 answerText를 두 번 탄다)", () => {
  it.each(["정의역 $\\{x|x\\ge -3\\}$, 치역 $\\{y|y\\le 0\\}$", "$\\{1,3\\}$", "$x=2$ 또는 $x=3$", "$\\frac{1}{2}$", "64\\pi\\text{cm}^2"])("%s", (raw) => {
    const once = answerText(raw);
    expect(answerText(once)).toBe(once);
  });
});

// 대수 교재: 밑이 분수인 로그, 소문항이 여럿인 답, Σ의 위아래 글자, 두 자리 지수
describe("고등 정답 표기(로그·Σ·소문항)", () => {
  it("밑이 분수인 로그가 깨지지 않는다", () => {
    expect(answerText("$\\log_{\\frac{1}{4}}20<-2$")).toBe("log_(1/4)20<-2");
    expect(answerDisplay("log_(1/4)20<-2")).toBe("$\\log_{\\frac{1}{4}} 20<-2$");
    expect(answerText("$\\log_{9}50<2$")).toBe("log₉50<2");
  });
  it("(1) (2) 소문항은 조각마다 수식(띄어쓰기 유지)", () => {
    expect(answerDisplay("(1) 5/6π (2) 7/4π")).toBe("(1) $\\frac{5}{6}\\pi $  (2) $\\frac{7}{4}\\pi $");
    expect(answerDisplay("(x-1)(x+2)")).toBe("$(x-1)(x+2)$");
  });
  it("Σ의 위아래 글자", () => {
    expect(answerDisplay(answerText("$\\sum_{k=1}^{n-1}f(k)$"))).toBe("$\\sum_{k=1}^{n-1} f(k)$");
  });
  it("두 자리 지수 a¹²", () => {
    expect(answerDisplay("a¹²")).toBe("$a^{12}$");
    expect(answerDisplay("x²")).toBe("$x^{2}$");
    expect(answerDisplay("-x²/y²")).toBe("$-\\frac{x^{2}}{y^{2}}$");
    expect(answerDisplay("E(X\u0305)=2")).toBe("$E(\\overline{X})=2$");
  });
});
