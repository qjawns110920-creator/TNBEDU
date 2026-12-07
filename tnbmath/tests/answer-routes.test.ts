import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  rows: [] as {
    id: string;
    number?: number;
    problemLatex: string;
    answer?: string | null;
    answerSource?: string | null;
    solution?: string | null;
    figureImageId?: string | null;
  }[],
  updates: [] as { id: string; data: Record<string, unknown> }[],
};
vi.mock("@/lib/api-auth", () => ({ requireStaff: async () => ({ id: "t" }) }));
vi.mock("@/lib/db", () => ({
  prisma: {
    mathProblem: {
      findMany: vi.fn(async () => db.rows),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        db.updates.push({ id: where.id, data });
        return { count: 1 };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        db.updates.push({ id: where.id, data });
        return {};
      }),
    },
  },
}));
const solve = vi.fn();
vi.mock("@/lib/claude", () => ({ solveForAnswers: (...a: unknown[]) => solve(...a) }));

import { POST as autoAnswer } from "@/app/api/math-problems/auto-answer/route";
import { POST as fillAnswers } from "@/app/api/math-problems/fill-answers/route";
const req = (body: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(body) }) as never;
const choice = "값은? ① 1 ② 2 ③ 3 ④ 4 ⑤ 5";

beforeEach(() => {
  db.updates.length = 0;
  solve.mockReset();
  process.env.ANTHROPIC_API_KEY = "test";
});

describe("AI로 정답 채우기", () => {
  it("두 풀이가 같은 문제만 'AI풀이'로 저장, 그림 문제는 건너뜀", async () => {
    db.rows = [
      { id: "a", problemLatex: choice },
      { id: "b", problemLatex: "$x+1=3$의 해는?" },
      { id: "c", problemLatex: "[그림]\n넓이는?" },
    ];
    solve
      .mockResolvedValueOnce({ answers: [{ i: 1, answer: "3" }, { i: 2, answer: "2" }] })
      .mockResolvedValueOnce({ answers: [{ i: 1, answer: "③" }, { i: 2, answer: "5" }] });
    const d = await (await autoAnswer(req({}))).json();
    expect(solve).toHaveBeenCalledTimes(2);
    expect(db.updates).toEqual([{ id: "a", data: { answer: "③", answerSource: "AI풀이" } }]);
    expect(d).toMatchObject({ filled: 1, answers: { a: "③" }, failedIds: ["b"], figureIds: ["c"], left: 0 });
  });
});

describe("정답지를 따로 올렸을 때", () => {
  it("같은 출처의 번호에 맞춰 '정답지'로 저장", async () => {
    db.rows = [
      { id: "p63", number: 63, problemLatex: choice, answer: null },
      { id: "p64", number: 64, problemLatex: "값을 구하시오.", answer: null },
    ];
    const d = await (await fillAnswers(req({ source: "교재A", answers: [{ number: 63, answer: "2" }, { number: 64, answer: "12" }] }))).json();
    expect(d).toEqual({ filled: 2, solutions: 0, matched: 2 });
    expect(db.updates.map((u) => [u.id, u.data])).toEqual([
      ["p63", { answer: "②", answerSource: "정답지" }],
      ["p64", { answer: "12", answerSource: "정답지" }],
    ]);
  });
  it("해설: 빈 해설·AI 풀이 문제에 넣고, 선생님 정답은 그대로 두고 해설만 채움", async () => {
    db.rows = [
      { id: "ai", number: 1, problemLatex: "값을 구하시오.", answer: "5", answerSource: "AI풀이", solution: "AI 풀이" },
      { id: "t", number: 2, problemLatex: "값을 구하시오.", answer: "7", answerSource: "선생님", solution: null },
      { id: "keep", number: 3, problemLatex: "값을 구하시오.", answer: "1", answerSource: "정답지", solution: "있던 해설" },
    ];
    const d = await (
      await fillAnswers(
        req({
          source: "교재A",
          answers: [
            { number: 1, answer: "6", solution: "인쇄 해설1" },
            { number: 2, answer: "8", solution: "인쇄 해설2" },
            { number: 3, answer: "1", solution: "인쇄 해설3" },
          ],
        })
      )
    ).json();
    expect(d).toEqual({ filled: 1, solutions: 2, matched: 3 });
    expect(db.updates.map((u) => [u.id, u.data])).toEqual([
      ["ai", { answer: "6", answerSource: "정답지", solution: "인쇄 해설1" }],
      ["t", { solution: "인쇄 해설2" }],
    ]);
  });
  it("출처가 없으면 거절", async () => {
    expect((await fillAnswers(req({ answers: [{ number: 1, answer: "1" }] }))).status).toBe(400);
  });
});
