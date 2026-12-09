import { describe, expect, it } from "vitest";
import { dbRegionFromUrl, judgeDbDistance, median, regionName } from "@/lib/speed-check";

describe("속도 점검", () => {
  it("왕복 시간으로 거리를 판단한다", () => {
    expect(judgeDbDistance(3)).toBe("same");
    expect(judgeDbDistance(40)).toBe("near");
    expect(judgeDbDistance(180)).toBe("far");
  });
  it("가운데 값을 쓴다(한 번 튀는 값 무시)", () => {
    expect(median([5, 6, 400, 5, 7])).toBe(6);
    expect(median([4, 8])).toBe(6);
    expect(median([])).toBe(0);
  });
  it("DB 주소에서 지역 이름만 꺼내고 나머지는 버린다", () => {
    expect(dbRegionFromUrl("libsql://mydb-myorg.aws-ap-northeast-1.turso.io")).toBe("aws-ap-northeast-1");
    expect(dbRegionFromUrl("libsql://mydb-myorg.aws-us-east-1.turso.io?x=1")).toBe("aws-us-east-1");
    expect(dbRegionFromUrl("libsql://mydb-myorg.turso.io")).toBeNull();
    expect(dbRegionFromUrl("file:./dev.db")).toBeNull();
    expect(dbRegionFromUrl(undefined)).toBeNull();
  });
  it("지역 코드를 사람이 읽는 이름으로", () => {
    expect(regionName("icn1")).toBe("서울");
    expect(regionName("iad1")).toBe("미국 동부(워싱턴)");
    expect(regionName("aws-ap-northeast-1")).toBe("도쿄");
    expect(regionName("zzz9")).toBe("zzz9");
    expect(regionName(null)).toBe("알 수 없음");
  });
});
