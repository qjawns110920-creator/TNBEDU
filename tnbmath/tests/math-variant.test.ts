import { describe, expect, it } from "vitest";
import {
  buildSolvePrompt,
  buildVariantPrompt,
  canMakeVariant,
  checkFormula,
  judgeVariant,
  makeFigureVariants,
  makeVariantDrafts,
  pngFromDataUrl,
  rawVariantFrom,
  verifyFigureVariants,
  parseSolved,
  parseVariants,
  sameAnswer,
  variantRecord,
  type RawVariant,
} from "@/lib/math-variant";
import { parseFigureSpec } from "@/lib/figure-spec";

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
  it("그림이 연결된 문제는 된다, [그림] 표시만 있고 그림이 없으면 안 된다", () => {
    expect(canMakeVariant({ problemLatex: "다음 그래프에서\n[그림]\n넓이는?" }).ok).toBe(false);
    expect(canMakeVariant({ problemLatex: "다음 그래프에서\n[그림]\n넓이는?", figureImageId: "img1" }).ok).toBe(true);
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

// ───────── 그림 문제 ─────────
const SPEC = { kind: "graph", view: { xmin: -1, xmax: 5, ymin: -2, ymax: 5 }, items: [{ type: "function", expr: "x^2-4x+3" }] };
const FIG = { problemLatex: "이차함수 $y=x^2-2x-3$의 그래프가 그림과 같을 때, 두 $x$절편 사이의 거리를 구하시오.\n[그림]", answer: "4", figureImageId: "img1" };
const IMG = { base64: "AAAA", mediaType: "image/png" as const };

describe("그림 문제 변형", () => {
  it("숫자 변형 3개, 원본 그림 안내와 설계도 작성법이 들어간다", () => {
    const p = buildVariantPrompt(FIG);
    expect(p).toContain('"number", "number", "number"');
    expect(p).toContain("[원본 그림]");
    expect(p).toContain('"figure"');
    expect(p).toContain("items 종류");
    expect(buildVariantPrompt(FREE)).not.toContain("[원본 그림]");
  });
  it("설계도로 새 그림을 그려 붙이고, 못 그리면 이유와 함께 뺀다. 구조 변형으로 와도 숫자 변형", () => {
    const drops: string[] = [];
    const out = parseVariants(
      {
        variants: [
          { kind: "structure", problemLatex: "이차함수 $y=x^2-4x+3$의 그래프가 그림과 같을 때, 두 $x$절편 사이의 거리를 구하시오.\n[그림]", answer: "2", figure: SPEC },
          { kind: "number", problemLatex: "이차함수 $y=x^2-6x+5$ …\n[그림]", answer: "4", figure: { kind: "graph" } },
          { kind: "number", problemLatex: "이차함수 $y=x^2-6x+8$ …\n[그림]", answer: "2" },
        ],
      },
      FIG,
      drops
    );
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("number");
    expect(out[0].figureSvg).toMatch(/^<svg/);
    expect(out[0].figure?.items?.length).toBe(1);
    expect(drops).toHaveLength(2);
    expect(drops[0]).toContain("변형 2");
  });
  it("숫자가 그림에만 있는 문제: 글이 원본과 같아도 그림이 있으면 받는다", () => {
    const out = parseVariants({ variants: [{ problemLatex: FIG.problemLatex, answer: "2", figure: SPEC }] }, FIG);
    expect(out).toHaveLength(1);
  });
  it("만들기는 원본 그림을 함께 보내고, 모두 못 그리면 이유를 담아 오류", async () => {
    let seen: unknown = null;
    const r = await makeFigureVariants(FIG, {
      generate: async (_p, image) => {
        seen = image;
        return { variants: [{ problemLatex: "$y=x^2-4x+3$\n[그림]", answer: "2", figure: SPEC }] };
      },
      solve: async () => ({}),
    }, IMG);
    expect(seen).toEqual(IMG);
    expect(r.pending).toHaveLength(1);
    await expect(
      makeFigureVariants(FIG, { generate: async () => ({ variants: [{ problemLatex: "x\n[그림]", answer: "1", figure: null }] }), solve: async () => ({}) }, IMG)
    ).rejects.toThrow("새 그림을 그리지 못해");
  });
  it("확인은 새 그림(PNG)을 문제 순서대로 붙여 다시 풀고, 그림 확인 안내를 단다", async () => {
    const a = v({ problemLatex: "A\n[그림]", answer: "2", answerFormula: "3-1", figure: null });
    const b = v({ problemLatex: "B\n[그림]", answer: "5", answerFormula: "1+1" }); // 계산식부터 틀림 → 다시 풀지 않음
    const c = v({ problemLatex: "C\n[그림]", answer: "4", answerFormula: null });
    let got: { prompt: string; images: unknown[] } | null = null;
    const drafts = await verifyFigureVariants([a, b, c], [IMG, IMG, null], {
      generate: async () => ({}),
      solve: async (prompt, images) => {
        got = { prompt, images: images ?? [] };
        return { answers: [{ i: 1, answer: "2" }, { i: 2, answer: "4" }] };
      },
    });
    expect(got!.images).toEqual([IMG, null]);
    expect(got!.prompt).toContain("[문제 n 그림]");
    expect(got!.prompt).not.toContain("B\n");
    expect(drafts.map((d) => d.check)).toEqual(["verified", "mismatch", "verified"]);
    expect(drafts[2].reasons.join(" ")).toContain("글만으로");
    expect(drafts.every((d) => d.reasons.some((r) => r.includes("원본과 나란히")))).toBe(true);
  });
  it("화면에서 돌아온 변형은 설계도를 다시 읽어 서버가 그림을 다시 그린다", () => {
    const r = rawVariantFrom({ problemLatex: "A", answer: "2", figure: SPEC, figureSvg: "<svg><script>x</script></svg>" });
    expect(r?.figureSvg).toMatch(/^<svg/);
    expect(r?.figureSvg).not.toContain("script");
    expect(rawVariantFrom({ problemLatex: "A", answer: "2", figure: { kind: "graph" } })).toBeNull();
    expect(rawVariantFrom({ problemLatex: "", answer: "2" })).toBeNull();
  });
  it("입체 설계도는 3D 그대로 두어, 화면에서 돌아와도 같은 그림을 다시 그린다", () => {
    const SOLID = { kind: "solid", items: [{ type: "cylinder", base: [0, 0, 0], r: 2, h: 5 }] };
    const out = parseVariants({ variants: [{ problemLatex: "원기둥 $r=2$\n[그림]", answer: "1", figure: SOLID }] }, FIG);
    expect(out[0].figure).toEqual(SOLID);
    const back = rawVariantFrom(JSON.parse(JSON.stringify(out[0])));
    expect(back?.figureSvg).toBe(out[0].figureSvg);
    expect(out[0].figureSvg).toContain("stroke-dasharray");
  });
  it("원본 그림을 함께 주면 그림 검사: 그림 이상은 정답 판정과 따로 표시", async () => {
    const a = v({ problemLatex: "A\n[그림]", answer: "2", answerFormula: null });
    const b = v({ problemLatex: "B\n[그림]", answer: "3", answerFormula: null });
    let seenOriginal: unknown = null;
    let prompt = "";
    const drafts = await verifyFigureVariants([a, b], [IMG, IMG], {
      generate: async () => ({}),
      solve: async (p, _imgs, original) => {
        seenOriginal = original;
        prompt = p;
        return { answers: [{ i: 1, answer: "2", figureOk: true }, { i: 2, answer: "3", figureOk: false, figureNote: "선이 엉켜 있어요" }] };
      },
    }, IMG);
    expect(seenOriginal).toEqual(IMG);
    expect(prompt).toContain("figureOk");
    expect(drafts[0].check).toBe("verified");
    expect(drafts[0].figureIssue).toBeFalsy();
    expect(drafts[1].check).toBe("verified"); // 정답은 맞으면 맞음 그대로
    expect(drafts[1].figureIssue).toBe("선이 엉켜 있어요");
    expect(drafts[1].reasons[0]).toContain("그림 이상");
  });
  it("그림 이상이 있으면 확인 체크 없이는 저장 못 한다", () => {
    const figure = { kind: "geometry", view: { xmin: -1, xmax: 2, ymin: -1, ymax: 2 }, points: { A: [0, 0], B: [1, 1] }, items: [{ type: "segment", from: "A", to: "B" }] };
    const base = { kind: "number", check: "verified", edited: false, problemLatex: "A\n[그림]", answer: "2", solution: "", figure, figureIssue: true };
    const no = variantRecord({ ...FIG, id: "o", source: null, sourceType: null, grade: null, unit: null, difficulty: null, typeCode: null }, { ...base, confirmed: false });
    expect("error" in no && no.error).toContain("확인했어요");
    const yes = variantRecord({ ...FIG, id: "o", source: null, sourceType: null, grade: null, unit: null, difficulty: null, typeCode: null }, { ...base, confirmed: true });
    expect("data" in yes ? yes.data?.variantCheck : null).toBe("teacher");
  });
  it("′ 붙은 점 이름(G′)도 그림 설계도에서 받는다", () => {
    const r = parseFigureSpec({ kind: "geometry", view: { xmin: -1, xmax: 2, ymin: -1, ymax: 2 }, points: { G: [0, 0], "G′": [1, 1] }, items: [{ type: "segment", from: "G", to: "G′" }] });
    expect("spec" in r).toBe(true);
  });
  it("못 그리는 그림(unsupported)은 이유와 함께 빠진다", () => {
    const drops: string[] = [];
    expect(parseVariants({ variants: [{ problemLatex: "x\n[그림]", answer: "1", figure: { kind: "unsupported", reason: "전개도" } }] }, FIG, drops)).toEqual([]);
    expect(drops[0]).toContain("전개도");
  });
  it("PNG data URL만 받는다", () => {
    expect(pngFromDataUrl("data:image/png;base64,QUJD")).toEqual({ base64: "QUJD", mediaType: "image/png" });
    expect(pngFromDataUrl("data:image/svg+xml;base64,QUJD")).toBeNull();
    expect(pngFromDataUrl(3)).toBeNull();
  });
  it("저장: 그림 문제는 설계도가 있어야 하고, 서버가 그린 그림과 숫자 변형으로 저장", () => {
    const original = { id: "p1", source: null, sourceType: null, grade: "고1", unit: "이차함수", difficulty: "중", typeCode: "T1", figureImageId: "img1" };
    const base = { kind: "structure", check: "verified", edited: false, confirmed: false, problemLatex: "$y=x^2-4x+3$\n[그림]", answer: "2", solution: "" };
    expect("error" in variantRecord(original, base)).toBe(true);
    const r = variantRecord(original, { ...base, figure: SPEC });
    if ("error" in r) throw new Error(r.error);
    expect(r.figureSvg).toMatch(/^<svg/);
    expect(r.data.variantKind).toBe("number");
  });
});
