import { describe, expect, it } from "vitest";
import { conceptLines, isRightPage, numberStarts, parseThemes, planBook } from "@/lib/book-plan";

describe("책 쪽 배치", () => {
  it("표지 1쪽, 목차 2쪽, 개념·간지는 오른쪽, 문제는 왼쪽에서 시작", () => {
    const { pages, toc } = planBook(
      [
        { conceptPages: 1, problemPages: 3 },
        { conceptPages: 2, problemPages: 2 },
      ],
      [15, 10]
    );
    expect(pages[0]).toEqual({ kind: "cover", page: 1 });
    expect(pages[1]).toEqual({ kind: "toc", page: 2 });
    for (const p of pages) {
      if (p.kind === "practice") expect(isRightPage(p.page)).toBe(true);
      if (p.kind === "concept" && p.part === 0) expect(isRightPage(p.page)).toBe(true);
      if (p.kind === "problems" && p.part === 0) expect(isRightPage(p.page)).toBe(false);
    }
    // 쪽 번호는 1부터 빈틈없이
    expect(pages.map((p) => p.page)).toEqual(pages.map((_, i) => i + 1));
    // 1단원: 3 개념 → 4 필기 → 5 간지 → 6·7·8 문제 / 2단원: 9·10 개념 → 11 간지 → 12 문제(왼쪽)
    expect(pages.map((p) => p.kind)).toEqual([
      "cover", "toc", "concept", "note", "practice", "problems", "problems", "problems",
      "concept", "concept", "practice", "problems", "problems",
    ]);
    expect(toc[0]).toMatchObject({ conceptPage: 3, practicePage: 5, problemPage: 6, firstNumber: 1, lastNumber: 15 });
    expect(toc[1]).toMatchObject({ conceptPage: 9, practicePage: 11, problemPage: 12, firstNumber: 16, lastNumber: 25 });
  });

  it("문제 쪽이 짝수 개로 끝나면 다음 개념 쪽 앞에 필기 쪽을 넣는다", () => {
    const { pages } = planBook(
      [
        { conceptPages: 1, problemPages: 2 },
        { conceptPages: 1, problemPages: 1 },
      ],
      [8, 4]
    );
    // 6·7 문제 → 다음 쪽 8(왼쪽)이라 필기 → 9 개념
    expect(pages.slice(5).map((p) => p.kind)).toEqual(["problems", "problems", "note", "concept", "note", "practice", "problems"]);
  });

  it("선생님용 정답과 해설은 맨 뒤에 이어 붙인다", () => {
    const { pages } = planBook([{ conceptPages: 1, problemPages: 1 }], [5], 2);
    expect(pages.slice(-2).map((p) => p.kind)).toEqual(["answers", "answers"]);
  });

  it("문항 번호는 책 전체로 이어진다", () => {
    expect(numberStarts([15, 10, 7])).toEqual([1, 16, 26]);
  });
});

describe("단원 목록 읽기", () => {
  it("모양이 이상한 줄은 버리고 값을 범위 안으로", () => {
    const t = parseThemes(
      JSON.stringify([
        { worksheetId: "a", title: " 다항식 ", concept: "# 개념", conceptPages: 9 },
        { title: "번호 없음" },
        "엉뚱한 값",
        { worksheetId: "b", conceptPages: "x" },
      ])
    );
    expect(t).toEqual([
      { worksheetId: "a", title: "다항식", concept: "# 개념", conceptPages: 4 },
      { worksheetId: "b", title: "", concept: "", conceptPages: 1 },
    ]);
    expect(parseThemes("{깨진")).toEqual([]);
  });
});

describe("개념 글 모양", () => {
  it("제목·목록·문단·빈 줄", () => {
    expect(conceptLines("# 곱셈 공식\n## 기본\n- $(a+b)^2$\n2. 둘째\n\n문단")).toEqual([
      { kind: "h1", text: "곱셈 공식" },
      { kind: "h2", text: "기본" },
      { kind: "li", text: "$(a+b)^2$", marker: "•" },
      { kind: "li", text: "둘째", marker: "2." },
      { kind: "gap" },
      { kind: "p", text: "문단" },
    ]);
  });
});
