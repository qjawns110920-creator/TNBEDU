import { describe, expect, it } from "vitest";
import { blockersOf, confirmMatches, imagesToDelete, specImageId, splitWorksheets } from "@/lib/source-delete-plan";

describe("출처로 지우기", () => {
  const ids = new Set(["p1", "p2"]);
  const ws = (id: string, o: Partial<Parameters<typeof splitWorksheets>[2][number]> = {}) => ({
    id, title: id, isBook: true, source: "LOGIN 대수", deletedAt: null, problemIds: ["p1", "p2"], ...o,
  });

  it("그 출처로 만든 교재만 함께 지우고, 다른 학습지는 막는다", () => {
    const { own, others } = splitWorksheets("LOGIN 대수", ids, [
      ws("교재"),
      ws("휴지통 교재", { deletedAt: "2026-12-28" }),
      ws("선생님 학습지", { isBook: false, source: null, problemIds: ["p1", "x9"] }),
      ws("섞인 교재", { problemIds: ["p1", "x9"] }),
      ws("다른 출처 교재", { source: "LOGIN 미적분Ⅰ" }),
    ]);
    expect(own.map((w) => w.id)).toEqual(["교재", "휴지통 교재"]);
    expect(others.map((w) => w.id)).toEqual(["선생님 학습지", "섞인 교재", "다른 출처 교재"]);
  });

  it("막는 이유를 쉬운 말로", () => {
    expect(blockersOf({ others: [], givenBooks: [], printBooks: [], placements: [] })).toEqual([]);
    const b = blockersOf({ others: [{ title: "1주차" }], givenBooks: [{ title: "LOGIN 대수", count: 2 }], printBooks: [], placements: [] });
    expect(b).toHaveLength(2);
    expect(b[0]).toContain("학생에게 준 교재");
    expect(b[1]).toContain("'1주차'");
  });

  it("남는 문제가 쓰는 그림은 남긴다", () => {
    const imgs = imagesToDelete(
      [
        { id: "p1", cropImageId: "c1", figureImageId: "f1", figureRedrawImageId: null },
        { id: "p2", cropImageId: "c2", figureImageId: "f1", figureRedrawImageId: "r2" },
      ],
      new Set(["r2"])
    );
    expect(imgs.sort()).toEqual(["c1", "c2", "f1"]);
  });

  it("설계도 속 그림 id·확인 글자", () => {
    expect(specImageId('{"imageId":"f1","spec":{}}')).toBe("f1");
    expect(specImageId("깨진 글")).toBeNull();
    expect(confirmMatches("LOGIN 대수", " LOGIN 대수 ")).toBe(true);
    expect(confirmMatches("LOGIN 대수", "LOGIN대수")).toBe(false);
    expect(confirmMatches("", "")).toBe(false);
  });
});
