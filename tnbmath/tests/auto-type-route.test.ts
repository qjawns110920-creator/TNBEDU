import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = [
  { id: "p1", grade: "고1", unit: "무리함수의 그래프와 직선의 위치관계", problemLatex: "y=\\sqrt{3x}+k 와 직선" },
  { id: "p2", grade: "고1", unit: "무리함수의 역함수", problemLatex: "f(x)=\\sqrt{x-2}의 역함수" },
];
const updates: { id: string; code: string }[] = [];
vi.mock("@/lib/api-auth", () => ({ requireStaff: async () => ({ id: "t" }) }));
vi.mock("@/lib/db", () => ({
  prisma: {
    mathProblem: {
      findMany: vi.fn(async () => rows),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string }; data: { typeCode: string } }) => {
        updates.push({ id: where.id, code: data.typeCode });
        return { count: 1 };
      }),
      count: vi.fn(async () => 0),
    },
  },
}));
const classify = vi.fn();
vi.mock("@/lib/claude", () => ({ classifyMathTypes: (...a: unknown[]) => classify(...a) }));

import { POST } from "@/app/api/math-problems/auto-type/route";
const req = (body: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(body) }) as never;

describe("AI 유형 붙이기 API", () => {
  beforeEach(() => {
    updates.length = 0;
    process.env.ANTHROPIC_API_KEY = "test";
  });
  it("목록에 있는 코드만 저장하고, 못 붙인 문제는 failedIds로", async () => {
    classify.mockResolvedValueOnce({ items: [{ id: "p1", code: "HC2-03-29" }, { id: "p2", code: "없는코드" }] });
    const d = await (await POST(req({}))).json();
    expect(updates).toEqual([{ id: "p1", code: "HC2-03-29" }]);
    expect(d).toEqual({ updated: 1, failedIds: ["p2"], left: 0 });
    // 같은 학년은 한 번에 묻고, 후보에 고1 유형이 들어간다
    expect(classify).toHaveBeenCalledTimes(1);
    expect(classify.mock.calls[0][0]).toContain("HC2-03-29 | 공통수학2");
  });
  it("AI가 모두 실패하면 이유를 알려 준다", async () => {
    classify.mockRejectedValueOnce(new Error("AI 오류"));
    const res = await POST(req({}));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("AI 오류");
  });
});
