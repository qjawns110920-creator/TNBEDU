import { describe, expect, it } from "vitest";
import {
  analyzePlacement,
  codeUsable,
  gradePlacement,
  newAccessCode,
  normalizeCode,
  piiCutoff,
  validateProfile,
  type AnalysisRow,
} from "@/lib/placement";

describe("입학테스트 응시 코드", () => {
  it("헷갈리는 글자 없이 8자리", () => {
    for (let i = 0; i < 50; i++) expect(newAccessCode()).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  });
  it("소문자·빈칸·하이픈을 적어도 같은 코드", () => expect(normalizeCode(" abcd-2345 ")).toBe("ABCD2345"));
  it("제출했거나 기한이 지나면 못 쓴다", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    const later = new Date("2026-12-04T11:00:00Z");
    expect(codeUsable({ status: "waiting", accessCode: "ABCD2345", codeExpiresAt: later }, now)).toBe(true);
    expect(codeUsable({ status: "submitted", accessCode: "ABCD2345", codeExpiresAt: later }, now)).toBe(false);
    expect(codeUsable({ status: "in_progress", accessCode: "ABCD2345", codeExpiresAt: now }, now)).toBe(false);
    expect(codeUsable({ status: "in_progress", accessCode: null, codeExpiresAt: later }, now)).toBe(false);
  });
});

describe("입학테스트 채점", () => {
  const items = [
    { id: "a", number: 1, answer: "③", points: 3, choicesCount: 5 },
    { id: "b", number: 2, answer: "1/2", points: 4, choicesCount: null },
    { id: "c", number: 3, answer: "2√3", points: 4, choicesCount: null },
    { id: "d", number: 4, answer: "②", points: 3, choicesCount: 5 },
  ];
  it("객관식 번호·주관식 값으로 채점하고 비운 답은 틀림", () => {
    const g = gradePlacement(
      items,
      new Map([
        ["a", { selected: "3", timeSpentMs: 30000 }],
        ["b", { selected: "0.5" }],
        ["c", { selected: "√12" }],
      ])
    );
    expect(g.rows.map((r) => r.isCorrect)).toEqual([true, true, true, false]);
    expect(g.score).toBe(11);
    expect(g.totalPoints).toBe(14);
    expect(g.correctCount).toBe(3);
    expect(g.rows[0].timeSpentMs).toBe(30000);
    expect(g.rows[3]).toMatchObject({ selected: "", points: 0, needsReview: false });
  });
  it("이상한 시간 값은 버린다", () => {
    const g = gradePlacement(items.slice(0, 1), new Map([["a", { selected: "③", timeSpentMs: -5 }]]));
    expect(g.rows[0].timeSpentMs).toBeNull();
  });
});

describe("응시자 정보 검사", () => {
  const ok = { name: " 김학생 ", grade: "중2", parentPhone: "010-1234-5678", consent: true };
  it("정상이면 다듬어서 돌려준다", () =>
    expect(validateProfile(ok)).toEqual({ name: "김학생", grade: "중2", school: null, parentPhone: "010-1234-5678" }));
  it("동의하지 않으면 응시할 수 없다", () => expect(validateProfile({ ...ok, consent: false })).toMatch(/동의/));
  it("이름·학년·연락처가 없으면 안내", () => {
    expect(validateProfile({ ...ok, name: "" })).toMatch(/이름/);
    expect(validateProfile({ ...ok, grade: "" })).toMatch(/학년/);
    expect(validateProfile({ ...ok, parentPhone: "010" })).toMatch(/연락처/);
  });
});

describe("결과 분석", () => {
  const row = (n: number, ok: boolean, unit: string | null, type: string | null, diff: string | null, t: number | null = 60000): AnalysisRow => ({
    number: n,
    isCorrect: ok,
    needsReview: false,
    points: ok ? 5 : 0,
    maxPoints: 5,
    unit,
    type,
    difficulty: diff,
    timeSpentMs: t,
  });
  const rows = [
    row(1, true, "일차방정식", "해 구하기", "하"),
    row(2, true, "일차방정식", "활용", "중"),
    row(3, false, "일차함수", "기울기", "중"),
    row(4, false, "일차함수", "그래프", "상"),
    row(5, true, "일차함수", "기울기", "상"),
    row(6, false, null, null, null, null),
  ];
  const a = analyzePlacement(rows);
  it("점수·맞힌 수·시간 합계", () => {
    expect(a).toMatchObject({ score: 15, maxScore: 30, scoreRate: 50, correct: 3, total: 6, totalTimeMs: 300000 });
  });
  it("단원별: 단원 없는 문항은 '단원 미지정'으로", () => {
    expect(a.byUnit.map((g) => [g.key, g.rate])).toEqual([
      ["일차방정식", 100],
      ["일차함수", 33],
      ["단원 미지정", 0],
    ]);
  });
  it("난이도는 하→중→상 순서", () => expect(a.byDifficulty.map((g) => g.key)).toEqual(["하", "중", "상", "난이도 미지정"]));
  it("유형은 정답률 낮은 순, 유형 없는 문항은 뺀다", () => {
    expect(a.byType[0].rate).toBe(0);
    expect(a.byType.reduce((n, g) => n + g.total, 0)).toBe(5);
  });
  it("보완 단원은 60% 미만, 미지정 제외", () => expect(a.weakUnits).toEqual(["일차함수"]));
});

describe("개인정보 보관 기간", () => {
  it("6개월(183일) 전 시각", () => {
    expect(piiCutoff(new Date("2026-12-04T00:00:00Z")).toISOString()).toBe("2026-06-04T00:00:00.000Z");
  });
});
