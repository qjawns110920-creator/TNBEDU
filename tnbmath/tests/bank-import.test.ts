import { describe, expect, it } from "vitest";
import { checkImportItem } from "@/lib/bank-import";

const base = {
  source: "쎈 공통수학1 2025",
  sourceType: "교재",
  number: 12,
  typeCode: "E5-1-01-01",
  problemLatex: "$3+4-2$의 값을 구하시오.",
  answer: "5",
  solution: "$3+4=7$, $7-2=5$",
  difficulty: "중",
};

describe("문제 묶음 한 문항 검사", () => {
  it("정상 문항: 유형에서 학년·단원을 채운다", () => {
    const r = checkImportItem(base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.item.grade).toBe("초5");
    expect(r.item.unit).toBeTruthy();
    expect(r.item.sourceType).toBe("교재");
    expect(r.warnings).toEqual([]);
  });

  it("학년이 유형과 다르면 유형의 학년으로 맞추고 알린다", () => {
    const r = checkImportItem({ ...base, grade: "고1" });
    expect(r.ok && r.item.grade).toBe("초5");
    expect(r.ok && r.warnings[0]).toContain("초5");
  });

  it("유형코드표에 없는 코드·빈 본문·빈 출처·이상한 출처 종류는 거부", () => {
    expect(checkImportItem({ ...base, typeCode: "X9-9" }).ok).toBe(false);
    expect(checkImportItem({ ...base, problemLatex: "  " }).ok).toBe(false);
    expect(checkImportItem({ ...base, source: "" }).ok).toBe(false);
    expect(checkImportItem({ ...base, sourceType: "인터넷" }).ok).toBe(false);
    expect(checkImportItem(null).ok).toBe(false);
  });

  it("정답·해설·유형이 없으면 넣되 경고한다", () => {
    const r = checkImportItem({ ...base, typeCode: undefined, answer: "", solution: null, grade: "고1" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.item.typeCode).toBeNull();
    expect(r.item.grade).toBe("고1");
    expect(r.warnings).toEqual(["유형 없음", "정답 없음", "해설 없음"]);
  });

  it("난이도 킬러 → 최상, 모르는 난이도는 비우고 경고", () => {
    expect(checkImportItem({ ...base, difficulty: "킬러" }).ok && (checkImportItem({ ...base, difficulty: "킬러" }) as { item: { difficulty: string } }).item.difficulty).toBe("최상");
    const r = checkImportItem({ ...base, difficulty: "아주 어려움" });
    expect(r.ok && r.item.difficulty).toBeNull();
    expect(r.ok && r.warnings.some((w) => w.includes("아주 어려움"))).toBe(true);
  });

  it("그림은 PNG/JPEG만, 번호·쪽은 양의 정수만", () => {
    expect(checkImportItem({ ...base, figure: { base64: "AAAA", mime: "image/gif" } }).ok).toBe(false);
    const r = checkImportItem({ ...base, number: -1, page: 2.5, figure: { base64: "AAAA", mime: "image/png", width: 10 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.item.number).toBeNull();
    expect(r.item.page).toBeNull();
    expect(r.item.figure?.width).toBe(10);
  });

  it("출처 종류를 안 적으면 기출", () => {
    const r = checkImportItem({ ...base, sourceType: undefined });
    expect(r.ok && r.item.sourceType).toBe("기출");
  });
});

describe("교재 번호(label)", () => {
  it("label을 받아 40자까지 남긴다", () => {
    const r = checkImportItem({ ...base, label: " 001-1 (2) " });
    expect(r.ok && r.item.label).toBe("001-1 (2)");
    const n = checkImportItem({ ...base });
    expect(n.ok && n.item.label).toBe(null);
  });
});
