import { describe, expect, it } from "vitest";
import { compileExpr } from "@/lib/figure-expr";

const at = (s: string, x: number) => compileExpr(s)!(x);

describe("그래프 식 계산기", () => {
  it("다항식과 곱셈 생략", () => {
    expect(at("x^2-4x+3", 1)).toBe(0);
    expect(at("2x(x-1)", 3)).toBe(12);
    expect(at("-x^2", 2)).toBe(-4); // 마이너스보다 거듭제곱이 먼저
    expect(at("2^x", 3)).toBe(8);
  });
  it("함수·상수·절댓값", () => {
    expect(at("sqrt(x+1)", 3)).toBe(2);
    expect(at("|x-1|+1", -2)).toBe(4);
    expect(at("2sin(pi x/2)", 1)).toBeCloseTo(2);
    expect(at("log2(x)", 8)).toBeCloseTo(3);
    expect(at("e^x", 0)).toBe(1);
  });
  it("LaTeX 모양도 읽는다", () => {
    expect(at("\\frac{1}{2}x^{2}", 2)).toBe(2);
    expect(at("\\sqrt{x}", 9)).toBe(3);
    expect(at("x²−1", 2)).toBe(3);
  });
  it("못 읽는 식은 null(모르는 문자, 괄호 짝)", () => {
    expect(compileExpr("x+y")).toBeNull();
    expect(compileExpr("(x+1")).toBeNull();
    expect(compileExpr("alert(1)")).toBeNull();
    expect(compileExpr("")).toBeNull();
  });
});
