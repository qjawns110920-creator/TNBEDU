import { describe, expect, it } from "vitest";
import { toLatexPreview as studentPreview } from "../../tnbmath-student/src/lib/math-preview";
import { toLatexPreview as adminPreview } from "@/lib/math-preview";

describe("학생 답 미리보기(수식으로 보여 주기)", () => {
  it.each([
    ["2√3", "2\\sqrt{3}"],
    ["√(x+1)", "\\sqrt{x+1}"],
    ["1/2", "\\frac{1}{2}"],
    ["(x+1)/3", "\\frac{x+1}{3}"],
    ["√3/3", "\\frac{\\sqrt{3}}{3}"],
    ["x^2+1", "x^{2}+1"],
    ["3π", "3\\pi "],
    ["1<=x<5", "1\\le x<5"],
    ["sin x", "\\sin  x"],
    ["sin(π/6)", "\\sin (\\frac{\\pi }{6})"],
    ["log₂8", "\\log_{2} 8"],
    ["log_(a)b", "\\log_{a} b"],
    ["2ln2", "2\\ln 2"],
    ["e^(2x)", "e^{2x}"],
    ["x→∞", "x\\to \\infty "],
    ["", ""],
  ])("%s → %s", (raw, out) => {
    expect(studentPreview(raw)).toBe(out);
    expect(adminPreview(raw)).toBe(out); // 관리자 화면 사본도 같게
  });
});

import { answerDisplay as studentDisplay } from "../../tnbmath-student/src/lib/math-preview";
import { answerDisplay as adminDisplay } from "@/lib/math-preview";

describe("답 보여 주기", () => {
  it.each([
    ["2√3", "$2\\sqrt{3}$"],
    ["풀이 참조", "풀이 참조"], // 한글은 글자 그대로(띄어쓰기 유지)
    ["$\\frac{1}{2}$", "$\\frac{1}{2}$"],
    ["", ""],
  ])("%s → %s", (v, out) => {
    expect(studentDisplay(v)).toBe(out);
    expect(adminDisplay(v)).toBe(out);
  });
});
