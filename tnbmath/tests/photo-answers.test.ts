import { describe, expect, it } from "vitest";
import { choiceValue, cleanPhotoAnswers, freeValue, photoPrompt } from "@/lib/photo-answers";

const items = [
  { number: 1, choicesCount: 5 },
  { number: 2, choicesCount: null },
  { number: 3, choicesCount: 5 },
  { number: 4, choicesCount: null },
];

describe("choiceValue", () => {
  it("여러 모양의 객관식 답을 동그라미 숫자로", () => {
    expect(choiceValue("③", 5)).toBe("③");
    expect(choiceValue("3", 5)).toBe("③");
    expect(choiceValue("(3)", 5)).toBe("③");
    expect(choiceValue("3번", 5)).toBe("③");
    expect(choiceValue(" ② ", 5)).toBe("②");
  });
  it("선지 수를 넘거나 못 읽으면 null", () => {
    expect(choiceValue("7", 5)).toBeNull();
    expect(choiceValue("⑥", 5)).toBeNull();
    expect(choiceValue("0", 5)).toBeNull();
    expect(choiceValue("가", 5)).toBeNull();
    expect(choiceValue("", 5)).toBeNull();
  });
});

describe("고등 답(LaTeX로 읽은 것)", () => {
  it("손으로 치는 모양으로", () => {
    expect(freeValue("\\log_{2}8")).toBe("log₂8");
    expect(freeValue("\\sin\\frac{\\pi}{6}")).toBe("sin(π/6)");
    expect(freeValue("e^{2x}")).toBe("e^(2x)");
  });
  it("JSON에서 역슬래시가 한 번만 와서 제어 문자가 된 명령 되살리기", () => {
    const parsed = JSON.parse('{"a":"\\frac{1}{2}","b":"3\\times 4","c":"x\\neq 1","d":"\\tan x"}');
    expect(freeValue(parsed.a)).toBe("1/2");
    expect(freeValue(parsed.b).replace(/\s/g, "")).toBe("3×4");
    expect(freeValue(parsed.c).replace(/\s/g, "")).toBe("x≠1");
    expect(freeValue(parsed.d)).toBe("tan x");
  });
});

describe("freeValue", () => {
  it("LaTeX는 손으로 치는 모양으로", () => {
    expect(freeValue("2\\sqrt{3}")).toBe("2√3");
    expect(freeValue("$\\frac{1}{2}$")).toBe("1/2");
    expect(freeValue("x \\le 3")).toBe("x ≤ 3");
  });
  it("이미 치는 모양이면 그대로, 긴 빼기표는 -", () => {
    expect(freeValue("2√3")).toBe("2√3");
    expect(freeValue("−5")).toBe("-5");
    expect(freeValue("답: 12")).toBe("12");
  });
});

describe("cleanPhotoAnswers", () => {
  it("정상 목록", () => {
    const r = cleanPhotoAnswers(items, [
      { number: 1, answer: "3" },
      { number: 2, answer: "2\\sqrt{3}" },
      { number: "3번", answer: "⑤" },
      { number: 4, answer: "x>3", unsure: false },
    ]);
    expect(r.fills).toEqual([
      { number: 1, value: "③", status: "ok" },
      { number: 2, value: "2√3", status: "ok" },
      { number: 3, value: "⑤", status: "ok" },
      { number: 4, value: "x>3", status: "ok" },
    ]);
    expect(r.missing).toEqual([]);
    expect(r.extra).toEqual([]);
  });
  it("못 읽은 번호·없는 번호·애매한 답", () => {
    const r = cleanPhotoAnswers(items, [
      { number: 1, answer: "8" }, // 선지 넘음 → 비우고 확인
      { number: 2, answer: "12", unsure: true },
      { number: 9, answer: "①" }, // 학습지에 없음
    ]);
    expect(r.fills).toEqual([
      { number: 1, value: "", status: "check" },
      { number: 2, value: "12", status: "check" },
    ]);
    expect(r.missing).toEqual([3, 4]);
    expect(r.extra).toEqual([9]);
  });
  it("같은 번호가 두 번이면 앞의 것 + 확인", () => {
    const r = cleanPhotoAnswers(items, [
      { number: 1, answer: "②" },
      { number: 1, answer: "④" },
    ]);
    expect(r.fills[0]).toEqual({ number: 1, value: "②", status: "check" });
  });
  it("이상한 입력은 무시", () => {
    expect(cleanPhotoAnswers(items, null).missing).toEqual([1, 2, 3, 4]);
    expect(cleanPhotoAnswers(items, [null, 3, { number: "x" }, { number: 2, answer: "  " }]).fills).toEqual([]);
  });
});

describe("photoPrompt", () => {
  it("문항 종류를 알려 준다", () => {
    const p = photoPrompt(items);
    expect(p).toContain("1번: 객관식(①~⑤)");
    expect(p).toContain("2번: 주관식");
  });
});
