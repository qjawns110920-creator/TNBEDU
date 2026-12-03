import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { imageKey, imageStorageMode } from "@/lib/math-image-store";
import { hiddenFromStudents, SOURCE_TYPES } from "@/lib/content-policy";

describe("그림 저장 위치", () => {
  it("R2가 설정돼 있으면 R2", () => {
    expect(imageStorageMode(true, true)).toBe("r2");
    expect(imageStorageMode(true, false)).toBe("r2");
  });
  it("R2가 없으면 로컬 개발은 DB, 운영은 저장 거부", () => {
    expect(imageStorageMode(false, false)).toBe("db");
    expect(imageStorageMode(false, true)).toBe("unavailable");
  });
  it("R2 파일 이름은 형식에 맞는 확장자", () => {
    expect(imageKey("abc", "image/png")).toBe("math-images/abc.png");
    expect(imageKey("abc", "image/jpeg")).toBe("math-images/abc.jpg");
    expect(imageKey("abc", "image/svg+xml")).toBe("math-images/abc.svg");
  });
});

describe("학생 앱 공개 규칙", () => {
  it("교재 문제만 학생에게 숨긴다", () => {
    expect(SOURCE_TYPES.filter(hiddenFromStudents)).toEqual(["교재"]);
    expect(hiddenFromStudents(null)).toBe(false);
  });
});
