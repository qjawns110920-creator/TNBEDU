import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { isTokenShape, newShareToken, shareUsable } from "@/lib/report-share";
import { attentionFlags, sortByAttention, type StudentReport } from "@/lib/report-format";

describe("학부모 리포트 링크", () => {
  it("토큰은 43자 무작위, 겹치지 않는다", () => {
    const set = new Set(Array.from({ length: 200 }, () => newShareToken()));
    expect(set.size).toBe(200);
    for (const t of set) expect(isTokenShape(t)).toBe(true);
    expect(isTokenShape("short")).toBe(false);
    expect(isTokenShape("a".repeat(42) + "/")).toBe(false);
  });
  it("끄거나 기한이 지나면 못 연다", () => {
    const now = new Date("2026-12-04T00:00:00Z");
    const later = new Date("2027-01-03T00:00:00Z");
    expect(shareUsable({ revokedAt: null, expiresAt: later }, now)).toBe(true);
    expect(shareUsable({ revokedAt: now, expiresAt: later }, now)).toBe(false);
    expect(shareUsable({ revokedAt: null, expiresAt: now }, now)).toBe(false);
  });
});

describe("주의가 필요한 학생", () => {
  const rep = (name: string, assigned: number, submitted: number, rate: number | null, prevRate: number | null) =>
    ({
      student: { id: name, name, grade: "중2", classes: [] },
      assignments: { assigned, submitted, rate: null, list: [] },
      accuracy: { rate, prevRate, correct: 0, total: 0, reviewing: 0 },
    }) as unknown as StudentReport;
  it("미제출·급락(15%p 이상)·낮음(50% 미만)", () => {
    expect(attentionFlags(rep("가", 3, 1, 80, 82), "지난주")).toEqual(["미제출 2개"]);
    expect(attentionFlags(rep("나", 2, 2, 60, 80), "지난주")).toEqual(["정답률 지난주보다 20%p 떨어짐"]);
    expect(attentionFlags(rep("다", 2, 2, 45, 50), "지난주")).toEqual(["정답률 45%"]);
    expect(attentionFlags(rep("라", 2, 2, 70, 80), "지난주")).toEqual([]); // 10%p는 괜찮음
    expect(attentionFlags(rep("마", 0, 0, null, 80), "지난주")).toEqual([]); // 푼 문제 없으면 정답률 판단 안 함
  });
  it("표시가 많은 학생이 위, 같으면 이름 순", () => {
    const rows = [rep("하", 2, 2, 90, 90), rep("가", 2, 2, 90, 90), rep("나", 3, 0, 30, 70)].map((report) => ({ report, flags: attentionFlags(report) }));
    expect(sortByAttention(rows).map((r) => r.report.student.name)).toEqual(["나", "가", "하"]);
  });
});
