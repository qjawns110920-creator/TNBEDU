import { describe, expect, it } from "vitest";
import { duplicateKey } from "@/lib/math-duplicate";
import { isTwin, swapAllToTwins, twinKey, twinPanel, type TwinTarget } from "@/lib/math-twin";

let n = 0;
const p = (text: string, more: Partial<TwinTarget> = {}): TwinTarget => ({
  id: `p${++n}`,
  typeCode: "M1-2-03-01-01",
  unit: "평행선",
  difficulty: "중",
  grade: "중1",
  dupKey: duplicateKey(text),
  variantOfId: null,
  figureImageId: null,
  ...more,
});

describe("쌍둥이 판별", () => {
  it("틀: 숫자만 #", () => {
    expect(twinKey("x+3=12")).toBe("x+#=#");
  });
  it("숫자만 다르면 쌍둥이", () => {
    expect(isTwin(p("이차방정식 $x^2-5x+6=0$의 두 근의 합을 구하시오."), p("이차방정식 $x^2-7x+12=0$의 두 근의 합을 구하시오."))).toBe(true);
  });
  it("완전히 같은 글(그림 없음)은 같은 문제 → 쌍둥이 아님", () => {
    const t = "이차방정식 $x^2-5x+6=0$의 두 근의 합을 구하시오.";
    expect(isTwin(p(t), p(t))).toBe(false);
  });
  it("글이 같아도 둘 다 그림이 있고 그림이 다르면 쌍둥이(숫자가 그림에만)", () => {
    const t = "다음 그림에서 $\\angle x+\\angle y+\\angle z$의 크기를 구하시오.";
    expect(isTwin(p(t, { figureImageId: "f1" }), p(t, { figureImageId: "f2" }))).toBe(true);
    expect(isTwin(p(t, { figureImageId: "f1" }), p(t, { figureImageId: "f1" }))).toBe(false);
    expect(isTwin(p(t, { figureImageId: "f1" }), p(t))).toBe(false);
  });
  it("숫자가 같고 말만 조금 다르면 같은 문제를 달리 옮긴 것 → 쌍둥이 아님", () => {
    expect(isTwin(p("방정식 $2x+3=11$의 해를 구하시오."), p("방정식 $2x+3=11$의 해를 구하여라."))).toBe(false);
  });
  it("글이 다른 같은 유형 문제는 쌍둥이 아님(유사)", () => {
    expect(isTwin(p("다음 그림에서 $\\angle x+\\angle y$의 크기를 구하시오. 직선 l과 m은 평행하다."), p("두 직선이 평행할 때 엇각의 크기가 $50^\\circ$이면 동위각은 몇 도인가?"))).toBe(false);
  });
  it("AI 변형은 쌍둥이(원본↔변형, 형제끼리)", () => {
    const o = p("원본 문제 $3+4$를 계산하시오.");
    const v1 = p("완전히 다른 글 1", { variantOfId: o.id });
    const v2 = p("완전히 다른 글 2", { variantOfId: o.id });
    expect(isTwin(o, v1)).toBe(true);
    expect(isTwin(v1, v2)).toBe(true);
  });
  it("조사·띄어쓰기만 조금 다르게 옮긴 긴 틀도 쌍둥이", () => {
    expect(
      isTwin(
        p("좌표평면 위의 두 점 $A(1, 2)$, $B(4, 6)$ 사이의 거리를 구하시오."),
        p("좌표평면 위의 두 점 $A(2, 3)$, $B(5, 7)$ 사이의 거리를 구하시오")
      )
    ).toBe(true);
  });
});

describe("실제 문장으로 기준 확인(2026-12-09 실측)", () => {
  it.each([
    ["이차방정식 $x^2-5x+6=0$의 두 근의 합을 구하시오.", "이차방정식 $x^2-7x+12=0$의 두 근의 합을 구하여라.", true], // 끝말만 다름
    ["두 수 $12$와 $18$의 최대공약수를 구하시오.", "두 수 $20$과 $30$의 최대공약수를 구하시오.", true], // 숫자 따라 조사 바뀜
    ["두 수 $12$와 $18$의 최대공약수를 구하시오.", "두 수 $20$과 $30$의 최소공배수를 구하시오.", false],
    ["일차함수 $y=2x+3$의 그래프의 기울기를 구하시오.", "일차함수 $y=3x+1$의 그래프의 y절편을 구하시오.", false],
    ["다음 그림에서 $\\angle x+\\angle y+\\angle z$의 크기를 구하시오. $34^\\circ$", "다음 그림에서 $\\angle x-\\angle y$의 크기를 구하시오. $28^\\circ$", false],
  ])("%s / %s → %s", (a, b, want) => {
    expect(isTwin(p(a), p(b))).toBe(want);
  });
});

describe("쌍둥이·유사 목록", () => {
  const base = p("이차방정식 $x^2-5x+6=0$의 두 근의 합을 구하시오.");
  const twinSame = p("이차방정식 $x^2-7x+12=0$의 두 근의 합을 구하시오.");
  const twinHard = p("이차방정식 $x^2-9x+20=0$의 두 근의 합을 구하시오.", { difficulty: "상" });
  const sim = p("이차방정식의 근과 계수의 관계를 이용하여 두 근의 곱을 구하시오. 단 계수는 정수이다.");
  const otherUnit = p("삼각형의 내각의 합을 구하시오.", { typeCode: "M1-2-05-01-01", unit: "삼각형" });
  const sameUnitOtherType = p("이차방정식의 판별식을 이용하여 실근의 개수를 구하시오. 단 계수는 정수이다.", { typeCode: "M1-2-03-01-02" });
  const all = [base, twinHard, sim, twinSame, otherUnit, sameUnitOtherType];

  it("쌍둥이 먼저(같은 난이도 우선), 유사는 따로, 관계없는 문제는 빠짐", () => {
    const r = twinPanel(base, all);
    expect(r.twins.map((x) => x.id)).toEqual([twinSame.id, twinHard.id]);
    expect(r.similar.map((x) => x.id)).toEqual([sim.id]);
  });
  it("유사는 같은 유형만: 같은 소단원·단원이라도 유형이 다르면 안 나옴", () => {
    const r = twinPanel(base, all);
    expect(r.similar.map((x) => x.id)).not.toContain(sameUnitOtherType.id);
    expect(twinPanel({ ...base, typeCode: null }, all).similar).toEqual([]);
  });
  it("난이도로 거르기", () => {
    const r = twinPanel(base, all, { difficulty: "상" });
    expect(r.twins.map((x) => x.id)).toEqual([twinHard.id]);
    expect(r.similar).toEqual([]);
  });
  it("이미 담은 문제는 뺀다", () => {
    expect(twinPanel(base, all, { excludeIds: [twinSame.id] }).twins.map((x) => x.id)).toEqual([twinHard.id]);
  });
  it("유사가 많으면 '더 불러오기'", () => {
    const many = Array.from({ length: 12 }, (_, i) => p(`유사 문제 ${"가나다라마바사아자차카타"[i]} 서로 다른 글입니다 근의 공식`));
    const r = twinPanel(base, many, { similarLimit: 10 });
    expect(r.similar.length).toBe(10);
    expect(r.moreSimilar).toBe(true);
  });
});

describe("전체 쌍둥이로 바꾸기", () => {
  it("문제마다 다른 쌍둥이, 없으면 그대로(번호 알려 줌)", () => {
    const a = p("방정식 $x+1=3$의 해를 구하시오.");
    const b = p("삼각형 ABC에서 각 A는 $30^\\circ$이다. 각 B를 구하시오. (그림 참고 없음)", { typeCode: "X", unit: "삼각형" });
    const a2 = p("방정식 $x+2=5$의 해를 구하시오.");
    const a3 = p("방정식 $x+4=9$의 해를 구하시오.");
    const a4 = p("방정식 $x+5=7$의 해를 구하시오.");
    const r = swapAllToTwins([a, b, a2], [a, b, a2, a3, a4]);
    expect(r.picks[0]?.id).toBe(a3.id); // a2는 이미 학습지에 있어 쓰지 않음
    expect(r.picks[1]).toBeNull();
    expect(r.picks[2]?.id).toBe(a4.id); // a3는 앞에서 썼다
    expect(r.missing).toEqual([1]);
  });
});
