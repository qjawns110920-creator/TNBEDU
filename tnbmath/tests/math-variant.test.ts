import { describe, expect, it } from "vitest";
import {
  buildSolvePrompt,
  buildVariantPrompt,
  canMakeVariant,
  checkFormula,
  judgeVariant,
  makeVariantDrafts,
  parseSolved,
  parseVariants,
  sameAnswer,
  variantRecord,
  type RawVariant,
} from "@/lib/math-variant";

const FREE = { problemLatex: "이차방정식 $x^2-5x+6=0$의 두 근의 합을 구하시오.", answer: "5", unit: "이차방정식" };
const CHOICE = {
  problemLatex: "$\\sqrt{12}+\\sqrt{27}$의 값은?\n① $3\\sqrt{3}$ ② $4\\sqrt{3}$ ③ $5\\sqrt{3}$ ④ $6\\sqrt{3}$ ⑤ $7\\sqrt{3}$",
  answer: "③",
};

const v = (o: Partial<RawVariant>): RawVariant => ({
  kind: "number",
  problemLatex: "이차방정식 $x^2-7x+12=0$의 두 근의 합을 구하시오.",
  answer: "7",
  answerFormula: "7",
  solution: "",
  change: "",
  ...o,
});

describe("변형할 수 있는 문제", () => {
  it("그림이 있으면 안 된다", () => {
    expect(canMakeVariant({ problemLatex: "다음 그래프에서\n[그림]\n넓이는?" }).ok).toBe(false);
    expect(canMakeVariant({ problemLatex: "넓이는?", figureImageId: "img1" }).ok).toBe(false);
    expect(canMakeVariant({ problemLatex: "  " }).ok).toBe(false);
    expect(canMakeVariant(FREE).ok).toBe(true);
  });
});

describe("AI에게 보낼 글", () => {
  it("객관식이면 선지와 answerValue를 요구한다", () => {
    expect(buildVariantPrompt(CHOICE)).toContain("answerValue");
    expect(buildVariantPrompt(FREE)).not.toContain("answerValue");
    expect(buildVariantPrompt(FREE)).toContain('"number", "number", "structure"');
  });
  it("다시 풀기 글에는 정답을 넣지 않는다", () => {
    const p = buildSolvePrompt(["문제A", "문제B"]);
    expect(p).toContain("[문제 2]\n문제B");
  });
});

describe("AI 답 정리", () => {
  it("원본과 같은 문제, 숫자가 안 바뀐 숫자 변형, 빈 답은 버린다", () => {
    const out = parseVariants(
      {
        variants: [
          { kind: "number", problemLatex: "이차방정식  $x^2 - 5x + 6 = 0$의 두 근의 합을 구하시오.", answer: "5" }, // 원본과 같음
          { kind: "number", problemLatex: "이차방정식 $x^2-5x+6=0$의 두 근의 곱을 구하시오.", answer: "6" }, // 숫자 그대로
          { kind: "number", problemLatex: "이차방정식 $x^2-7x+12=0$의 두 근의 합을 구하시오.", answer: "" },
          { kind: "number", problemLatex: "이차방정식 $x^2-7x+12=0$의 두 근의 합을 구하시오.", answer: 7, answerFormula: "7" },
          { kind: "structure", problemLatex: "이차방정식 $x^2-5x+6=0$의 두 근의 곱을 구하시오.", answer: "6", answerFormula: "null" },
        ],
      },
      FREE
    );
    expect(out.map((x) => x.answer)).toEqual(["7", "6"]);
    expect(out[1].answerFormula).toBeNull();
  });
  it("객관식 원본이면 선지가 있어야 하고, 답은 원문자로 맞춘다", () => {
    const out = parseVariants(
      {
        variants: [
          { kind: "number", problemLatex: "$\\sqrt{8}+\\sqrt{18}$의 값은?", answer: "5√2" },
          { kind: "number", problemLatex: "$\\sqrt{8}+\\sqrt{18}$의 값은?\n① $\\sqrt{2}$ ② $2\\sqrt{2}$ ③ $3\\sqrt{2}$ ④ $4\\sqrt{2}$ ⑤ $5\\sqrt{2}$", answer: "5" },
        ],
      },
      CHOICE
    );
    expect(out).toHaveLength(1);
    expect(out[0].answer).toBe("⑤");
  });
  it("형식이 깨진 결과는 빈 목록", () => {
    expect(parseVariants(null, FREE)).toEqual([]);
    expect(parseVariants({ variants: "x" }, FREE)).toEqual([]);
  });
  it("다시 풀기 답을 번호에 맞춰 읽는다", () => {
    expect(parseSolved({ answers: [{ i: 2, answer: "3" }, { i: 1, answer: "null" }] }, 3)).toEqual([null, "3", null]);
  });
});

describe("계산식 확인", () => {
  it("주관식: 식의 값과 정답 비교", () => {
    expect(checkFormula(v({ answer: "7", answerFormula: "(5+9)/2" }))).toBe("ok");
    expect(checkFormula(v({ answer: "2\\sqrt{3}", answerFormula: "sqrt(12)" }))).toBe("ok");
    expect(checkFormula(v({ answer: "\\frac{3}{2}", answerFormula: "6/4" }))).toBe("ok");
    expect(checkFormula(v({ answer: "8", answerFormula: "(5+9)/2" }))).toBe("fail");
    expect(checkFormula(v({ answerFormula: null }))).toBe("none");
  });
  it("객관식: 정답 선지의 내용과 비교", () => {
    const p = "$\\sqrt{8}+\\sqrt{18}$의 값은?\n① $\\sqrt{2}$ ② $2\\sqrt{2}$ ③ $3\\sqrt{2}$ ④ $4\\sqrt{2}$ ⑤ $5\\sqrt{2}$";
    expect(checkFormula(v({ problemLatex: p, answer: "⑤", answerFormula: "sqrt(8)+sqrt(18)" }))).toBe("ok");
    expect(checkFormula(v({ problemLatex: p, answer: "④", answerFormula: "sqrt(8)+sqrt(18)" }))).toBe("fail");
  });
});

describe("판정", () => {
  it("표기가 달라도 같은 값이면 같은 답", () => {
    expect(sameAnswer("③", "3")).toBe(true);
    expect(sameAnswer("③", "④")).toBe(false);
    expect(sameAnswer("\\frac{1}{2}", "0.5")).toBe(true);
    expect(sameAnswer("ㄱ, ㄷ", "ㄱ,ㄷ")).not.toBe(false);
  });
  it("계산식이 틀리면 불일치, 다시 푼 답이 같으면 검증됨, 다르면 불일치", () => {
    expect(judgeVariant(v({ answer: "8", answerFormula: "7" }), "8").check).toBe("mismatch");
    expect(judgeVariant(v({}), "7").check).toBe("verified");
    const bad = judgeVariant(v({}), "12");
    expect(bad.check).toBe("mismatch");
    expect(bad.reasons[0]).toContain("12");
  });
  it("다시 풀기가 답을 못 정하면 검증 못 함, 구조 변형은 직접 확인 안내", () => {
    const d = judgeVariant(v({ kind: "structure" }), null);
    expect(d.check).toBe("unverifiable");
    expect(d.reasons.join(" ")).toContain("직접 확인");
  });
});

describe("전체 흐름(가짜 AI)", () => {
  it("계산식이 틀린 것은 다시 풀지 않고, 나머지는 한 번에 다시 푼다", async () => {
    const prompts: string[] = [];
    const drafts = await makeVariantDrafts(FREE, {
      generate: async () => ({
        variants: [
          { kind: "number", problemLatex: "$x^2-7x+12=0$의 두 근의 합은?", answer: "7", answerFormula: "3+4" },
          { kind: "number", problemLatex: "$x^2-9x+20=0$의 두 근의 합은?", answer: "10", answerFormula: "4+5" },
          { kind: "structure", problemLatex: "$x^2-5x+6=0$의 두 근의 제곱의 합은?", answer: "13", answerFormula: "2^2+3^2" },
        ],
      }),
      solve: async (p) => {
        prompts.push(p);
        return { answers: [{ i: 1, answer: "7" }, { i: 2, answer: "12" }] };
      },
    });
    expect(drafts.map((d) => d.check)).toEqual(["verified", "mismatch", "mismatch"]);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).not.toContain("9x+20"); // 계산식부터 틀린 문제는 다시 풀지 않음
  });
  it("다시 풀기가 실패해도 만든 문제는 돌려준다", async () => {
    const drafts = await makeVariantDrafts(FREE, {
      generate: async () => ({ variants: [{ kind: "number", problemLatex: "$x^2-7x+12=0$의 두 근의 합은?", answer: "7" }] }),
      solve: async () => {
        throw new Error("timeout");
      },
    });
    expect(drafts[0].check).toBe("unverifiable");
  });
  it("그림 문제·빈 결과는 오류", async () => {
    const ai = { generate: async () => ({ variants: [] }), solve: async () => ({}) };
    await expect(makeVariantDrafts({ problemLatex: "[그림]" }, ai)).rejects.toThrow("그림");
    await expect(makeVariantDrafts(FREE, ai)).rejects.toThrow("만들지 못했어요");
  });
});

describe("저장 규칙", () => {
  const original = { id: "p1", source: "쎈 수1 123번", sourceType: "교재", grade: "고1", unit: "이차방정식", difficulty: "중", typeCode: "T1" };
  const base = { kind: "number", check: "verified", edited: false, confirmed: false, problemLatex: "$x^2-7x+12=0$의 두 근의 합은?", answer: "7", solution: "" };
  it("검증된 그대로면 바로 저장, 원본 정보와 출처 종류를 물려받는다", () => {
    const r = variantRecord(original, base);
    if ("error" in r) throw new Error(r.error);
    expect(r.data).toMatchObject({ variantOfId: "p1", variantKind: "number", variantCheck: "verified", sourceType: "교재", typeCode: "T1", unit: "이차방정식" });
    expect(r.data.source).toBe("쎈 수1 123번 · AI 숫자 변형");
    expect(r.data.solution).toBeNull();
  });
  it("검증 안 됐거나 선생님이 고쳤으면 '확인했어요'가 있어야 한다", () => {
    expect("error" in variantRecord(original, { ...base, check: "mismatch" })).toBe(true);
    expect("error" in variantRecord(original, { ...base, edited: true })).toBe(true);
    const r = variantRecord(original, { ...base, check: "unverifiable", confirmed: true });
    expect("data" in r ? r.data?.variantCheck : null).toBe("teacher");
  });
  it("객관식 정답은 원문자로, 빈 정답·그림 문제는 거절", () => {
    const p = "값은?\n① 1 ② 2 ③ 3 ④ 4 ⑤ 5";
    const r = variantRecord(original, { ...base, problemLatex: p, answer: "2번" });
    expect("data" in r ? r.data?.answer : null).toBe("②");
    expect("error" in variantRecord(original, { ...base, problemLatex: p, answer: "7" })).toBe(true);
    expect("error" in variantRecord(original, { ...base, answer: " " })).toBe(true);
    expect("error" in variantRecord(original, { ...base, problemLatex: "[그림] 넓이는?" })).toBe(true);
  });
});
