import { describe, expect, it } from "vitest";
import {
  buildOriginSpecPrompt,
  checkOriginSpec,
  figureRatioDrift,
  figureShapeIssue,
  makeOriginSpec,
  readStoredSpec,
  storedSpecText,
  type OriginAi,
} from "@/lib/figure-origin";
import { buildVariantPrompt, parseVariants } from "@/lib/math-variant";

const IMG = { base64: "AAAA", mediaType: "image/png" as const };
// 삼각형 ABC와 무게중심 G, G′
const TRI = {
  kind: "geometry",
  view: { xmin: -1, xmax: 9, ymin: -1, ymax: 7 },
  points: { A: [2, 6], B: [0, 0], C: [8, 0], G: [10 / 3, 2], "G′": [4, 1] },
  items: [
    { type: "polygon", points: ["A", "B", "C"] },
    { type: "segment", from: "A", to: "G′" },
    { type: "point", at: "G", label: "G" },
    { type: "point", at: "G′", label: "G′" },
  ],
};

describe("원본 그림 설계도", () => {
  it("저장 글자 ↔ 읽기: 그림 id가 같을 때만 쓴다", () => {
    const t = storedSpecText({ imageId: "img1", spec: TRI, checked: "ok" });
    expect(readStoredSpec(t, "img1")?.checked).toBe("ok");
    expect(readStoredSpec(t, "img1")?.svg).toContain("<svg");
    expect(readStoredSpec(t, "img2")).toBeNull(); // 그림이 바뀌면 새로 만든다
    expect(readStoredSpec("{깨짐", "img1")).toBeNull();
    expect(readStoredSpec(null, "img1")).toBeNull();
  });

  it("만들기: 못 그리면 이유를 알려 주고 한 번 더 묻는다", async () => {
    const prompts: string[] = [];
    const ai: OriginAi = {
      spec: async (p) => {
        prompts.push(p);
        return prompts.length === 1 ? { kind: "geometry" } : TRI;
      },
      check: async () => ({}),
    };
    const r = await makeOriginSpec("삼각형 [그림]", IMG, ai);
    expect(r.svg).toContain("<svg");
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("[다시 적기]");
    expect(prompts[0]).toContain("G′");
  });

  it("만들기: 두 번 다 못 그리면 오류", async () => {
    const ai: OriginAi = { spec: async () => ({ kind: "unsupported", reason: "전개도" }), check: async () => ({}) };
    await expect(makeOriginSpec("x", IMG, ai)).rejects.toThrow("설계도");
  });

  it("검사: 같으면 ok, 다르면 고친 설계도로 fixed, 고친 것도 못 쓰면 unchecked", async () => {
    const same: OriginAi = { spec: async () => TRI, check: async () => ({ ok: true }) };
    expect((await checkOriginSpec(TRI, IMG, IMG, same)).checked).toBe("ok");
    const fixedSpec = { ...TRI, points: { ...TRI.points, A: [3, 6] } };
    const fix: OriginAi = { spec: async () => TRI, check: async () => ({ ok: false, note: "A 위치", figure: fixedSpec }) };
    const r = await checkOriginSpec(TRI, IMG, IMG, fix);
    expect(r.checked).toBe("fixed");
    expect((r.spec as typeof TRI).points.A).toEqual([3, 6]);
    expect(r.note).toBe("A 위치");
    const bad: OriginAi = { spec: async () => TRI, check: async () => ({ ok: false, note: "다름", figure: { kind: "x" } }) };
    expect((await checkOriginSpec(TRI, IMG, IMG, bad)).checked).toBe("unchecked");
    const err: OriginAi = { spec: async () => TRI, check: async () => { throw new Error("x"); } };
    expect((await checkOriginSpec(TRI, IMG, IMG, err)).checked).toBe("unchecked");
  });

  it("구조 검사: 점 이름·그린 것 종류가 같아야 한다(숫자는 달라도 됨)", () => {
    const moved = { ...TRI, points: { ...TRI.points, C: [9, 0] } };
    expect(figureShapeIssue(TRI, moved)).toBeNull();
    const renamed = { ...TRI, points: { A: [2, 6], B: [0, 0], C: [8, 0], G: [10 / 3, 2], H: [4, 1] } };
    expect(figureShapeIssue(TRI, renamed)).toContain("G′");
    const fewer = { ...TRI, items: TRI.items.slice(0, 3) };
    expect(figureShapeIssue(TRI, fewer)).toContain("종류나 개수");
    expect(figureShapeIssue(TRI, { kind: "table", table: { rows: [["1"]] } })).toContain("종류");
  });

  it("비율 검사: 크기만 키우면 0, 모양이 바뀌면 크다", () => {
    const scaled = { ...TRI, points: Object.fromEntries(Object.entries(TRI.points).map(([k, p]) => [k, p.map((v) => v * 2)])) };
    expect(figureRatioDrift(TRI, scaled)).toBeLessThan(1e-9);
    const squashed = { ...TRI, points: { ...TRI.points, A: [2, 2] } };
    expect(figureRatioDrift(TRI, squashed)).toBeGreaterThan(0.3);
  });

  it("원본 설계도가 있으면: 변형 글에 설계도를 넣고, 구조가 다른 변형은 빼고, 비율이 많이 바뀌면 알린다", () => {
    const src = { problemLatex: "삼각형에서 $AB=6$일 때 [그림]\n[그림]", answer: "4", figureImageId: "img1", figureSpec: TRI };
    const prompt = buildVariantPrompt(src);
    expect(prompt).toContain("[원본 설계도]");
    expect(prompt).toContain("±30%");
    expect(prompt).toContain('"G′"');
    const drops: string[] = [];
    const out = parseVariants(
      {
        variants: [
          { problemLatex: "삼각형에서 $AB=8$일 때\n[그림]", answer: "5", figure: { ...TRI, points: { ...TRI.points, C: [9, 0] } } },
          { problemLatex: "삼각형에서 $AB=7$일 때\n[그림]", answer: "6", figure: { ...TRI, points: { A: [2, 6], B: [0, 0], C: [8, 0], G: [3, 2], H: [4, 1] } } },
          { problemLatex: "삼각형에서 $AB=9$일 때\n[그림]", answer: "7", figure: { ...TRI, points: { ...TRI.points, A: [2, 2] } } },
        ],
      },
      src,
      drops
    );
    expect(out).toHaveLength(2);
    expect(out[0].figureNote).toBeNull();
    expect(out[1].figureNote).toContain("비율");
    expect(drops[0]).toContain("모양이 달라");
  });

  it("설계도 글에 ′ 이름 안내가 있다", () => {
    expect(buildOriginSpecPrompt("x")).toContain("′");
  });
});
