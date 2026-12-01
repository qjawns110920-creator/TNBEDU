import { describe, expect, it } from "vitest";
import { duplicateKey, findDuplicate, similarity } from "@/lib/math-duplicate";

const base = "함수 $f(x)=x^2-4x+3$에 대하여 $\\dfrac{f(3)}{f(0)}$의 값은?";

describe("중복 문제 비교용 글자", () => {
  it("띄어쓰기·$·\\dfrac/\\frac 차이는 같은 글자가 된다", () => {
    const other = "함수  f(x) = x^2 - 4x + 3 에 대하여 $\\frac{f(3)}{f(0)}$ 의 값은?";
    expect(duplicateKey(other)).toBe(duplicateKey(base));
  });

  it("그림 자리표시는 무시한다", () => {
    expect(duplicateKey(base + " [[그림]]")).toBe(duplicateKey(base));
  });
});

describe("중복 문제 찾기", () => {
  const cands = [
    { id: "p1", key: duplicateKey(base), label: "2024 9월 모평 7번" },
    { id: "p2", key: duplicateKey("다음 극한값을 구하시오. $\\lim_{x\\to 1}\\frac{x^2-1}{x-1}$"), label: "쎈 12번" },
  ];

  it("AI가 조금 다르게 읽은 같은 문제는 찾아낸다", () => {
    const ocr = "함수 $f(x)=x^2-4x+3$ 에 대하여 $\\frac{f(3)}{f(0)}$ 의 값은 ?";
    expect(findDuplicate(duplicateKey(ocr), cands)?.id).toBe("p1");
  });

  it("숫자가 바뀐 쌍둥이 문제는 중복으로 보지 않는다", () => {
    const twin = "함수 $f(x)=x^2-6x+5$에 대하여 $\\dfrac{f(5)}{f(0)}$의 값은?";
    const s = similarity(duplicateKey(twin), duplicateKey(base));
    expect(s).toBeLessThan(0.92);
    expect(findDuplicate(duplicateKey(twin), cands)).toBeNull();
  });

  it("숫자 하나만 달라도 다른 문제로 본다(글자는 0.92보다 비슷해도)", () => {
    const one = "함수 $f(x)=x^2-4x+5$에 대하여 $\\dfrac{f(3)}{f(0)}$의 값은?";
    expect(similarity(duplicateKey(one), duplicateKey(base))).toBeGreaterThan(0.92);
    expect(findDuplicate(duplicateKey(one), cands)).toBeNull();
  });

  it("전혀 다른 문제는 null", () => {
    expect(findDuplicate(duplicateKey("삼각형 ABC의 넓이를 구하시오."), cands)).toBeNull();
  });
});
