import { describe, expect, it } from "vitest";
import { agreedAnswer, canAiSolve, fitAnswer, matchPrinted, matchPrintedAnswers, parsePrintedAnswers } from "@/lib/math-answer-fill";

const choice = "다음 값은? ① 1 ② 2 ③ 3 ④ 4 ⑤ 5";
const free = "$x^2=4$의 양수 해를 구하시오.";

describe("정답 자동 채우기", () => {
  it("정답지 목록 정리: 이상한 줄·서로 다른 같은 번호는 버림", () => {
    expect(
      parsePrintedAnswers([
        { number: 1, answer: "③" },
        { number: "2", answer: 12 },
        { number: 3, answer: "" },
        { number: 4, answer: "①" },
        { number: 4, answer: "②" },
        { number: 5, answer: "⑤" },
        { number: 5, answer: "⑤" },
      ])
    ).toEqual([
      { number: 1, answer: "③" },
      { number: 2, answer: "12" },
      { number: 5, answer: "⑤" },
    ]);
    expect(parsePrintedAnswers("x")).toEqual([]);
  });
  it("해설: 같은 번호가 다음 쪽으로 이어지면 붙이고, 답이 없는 번호는 버림", () => {
    expect(
      parsePrintedAnswers([
        { number: 1, answer: "③", solution: "$a=1$이므로" },
        { number: 1, solution: "답은 ③" },
        { number: 2, solution: "답 없는 해설" },
        { number: 3, answer: "12" },
      ])
    ).toEqual([
      { number: 1, answer: "③", solution: "$a=1$이므로\n답은 ③" },
      { number: 3, answer: "12" },
    ]);
  });
  it("번호로 맞출 때 해설도 함께", () => {
    const m = matchPrinted(
      [
        { key: "a", number: 1, problemLatex: free },
        { key: "b", number: 2, problemLatex: choice },
      ],
      [
        { number: 1, answer: "2", solution: "$x=\\pm 2$ 중 양수" },
        { number: 2, answer: "7", solution: "버려질 해설" },
      ]
    );
    expect([...m]).toEqual([["a", { answer: "2", solution: "$x=\\pm 2$ 중 양수" }]]);
  });
  it("객관식은 원문자로", () => {
    expect(fitAnswer("3", choice)).toBe("③");
    expect(fitAnswer("(4)", choice)).toBe("④");
    expect(fitAnswer("12", free)).toBe("12");
  });
  it("번호로 맞추되, 같은 번호 문제가 여럿이면 넣지 않음", () => {
    const m = matchPrintedAnswers(
      [
        { key: "a", number: 63, problemLatex: choice },
        { key: "b", number: 64, problemLatex: free },
        { key: "c", number: 1, problemLatex: free },
        { key: "d", number: 1, problemLatex: free },
        { key: "e", number: 65, problemLatex: choice },
      ],
      [
        { number: 63, answer: "2" },
        { number: 64, answer: "2" },
        { number: 1, answer: "7" },
        { number: 65, answer: "17" }, // 객관식인데 선지 번호가 아님 → 넣지 않음
      ]
    );
    expect([...m]).toEqual([
      ["a", "②"],
      ["b", "2"],
    ]);
  });
  it("AI 두 번 풀이가 같을 때만", () => {
    expect(agreedAnswer("③", "3", choice)).toBe("③");
    expect(agreedAnswer("③", "④", choice)).toBeNull();
    expect(agreedAnswer("2", "2", free)).toBe("2");
    expect(agreedAnswer("\\frac{1}{2}", "0.5", free)).toBe("\\frac{1}{2}");
    expect(agreedAnswer("2", "3", free)).toBeNull();
    expect(agreedAnswer(null, "3", free)).toBeNull();
  });
  it("그림 있는 문제는 AI가 풀지 않음", () => {
    expect(canAiSolve({ problemLatex: free })).toBe(true);
    expect(canAiSolve({ problemLatex: "[그림]\n넓이는?" })).toBe(false);
    expect(canAiSolve({ problemLatex: free, figureImageId: "f" })).toBe(false);
  });
});
