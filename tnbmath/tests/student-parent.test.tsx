// 묶음 3(학생·학부모): 오늘 할 일, 비슷한 문제 고르기, 주간·월간 리포트 계산·CSV·PDF
import { describe, expect, it, vi } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";

vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/generate-core", () => ({ generateVerifiedQuestion: vi.fn() }));

import {
  analyzeAnswers,
  isValidPeriod,
  monthOf,
  monthRange,
  periodLabel,
  periodRates,
  reportsToCsv,
  shiftMonth,
  shiftWeek,
  weekOf,
  weekRange,
  type StudentReport,
} from "@/lib/report-format";
import ParentReportPDF from "@/components/pdf/ParentReportPDF";
import { buildToday } from "../../tnbmath-student/src/lib/today";
import { countPdfPages } from "./fixtures";

describe("오늘 할 일", () => {
  const now = new Date("2026-10-30T03:00:00Z").getTime();
  const asg = (id: string, dueAt: string | null, done = false) => ({
    id,
    title: id,
    dueAt,
    subject: "english",
    className: "고2 A",
    submission: done ? { id: "s", status: "graded", score: 1, totalPoints: 1, submittedAt: "x" } : null,
  });
  it("낸 과제는 빼고, 마감 지난 것 → 가까운 것 → 마감 없는 것 순", () => {
    const items = buildToday(
      [asg("없음", null), asg("다음주", "2026-11-05T00:00:00Z"), asg("어제", "2026-10-29T00:00:00Z"), asg("냄", "2026-10-31T00:00:00Z", true)],
      [],
      0,
      now
    );
    expect(items.map((i) => i.id)).toEqual(["어제", "다음주", "없음"]);
    expect(items[0]).toMatchObject({ overdue: true });
  });
  it("안 본 영상과 복습할 오답이 뒤에 붙는다", () => {
    const v = (id: string, completed: boolean, percent = 0) => ({
      id, title: id, subject: "english", description: null, url: "", provider: "url",
      progress: completed || percent ? { positionSec: 0, percent, completed } : null,
    });
    const items = buildToday([], [v("본것", true, 100), v("반쯤", false, 40), v("안봄", false)], 3, now);
    expect(items.map((i) => i.kind + ":" + i.id)).toEqual(["video:반쯤", "video:안봄", "wrong:wrong"]);
    expect(items[0].sub).toContain("40%");
    expect(items[2].title).toContain("3개");
  });
});

describe("리포트 기간", () => {
  it("한국 시간 달 경계", () => {
    const { start, end } = monthRange("2026-10");
    expect(start.toISOString()).toBe("2026-09-30T15:00:00.000Z");
    expect(end.toISOString()).toBe("2026-10-31T15:00:00.000Z");
    expect(monthOf(new Date("2026-10-31T16:00:00Z"))).toBe("2026-11"); // 한국 11/1 01시
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-11", 2)).toBe("2027-01");
  });
  it("주는 한국 시간 월요일 0시 ~ 다음 월요일 0시", () => {
    // 2026-12-06(일) 23:30 KST = 14:30Z → 그 주 월요일 11/30
    expect(weekOf(new Date("2026-12-06T14:30:00Z"))).toBe("2026-11-30");
    // 2026-12-07(월) 00:30 KST = 12/6 15:30Z → 새 주
    expect(weekOf(new Date("2026-12-06T15:30:00Z"))).toBe("2026-12-07");
    const { start, end } = weekRange("2026-11-30");
    expect(start.toISOString()).toBe("2026-11-29T15:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-06T15:00:00.000Z");
    expect(shiftWeek("2026-12-28", 1)).toBe("2027-01-04");
  });
  it("기간 검사: 주간 key는 실제 월요일만", () => {
    expect(isValidPeriod("week", "2026-11-30")).toBe(true);
    expect(isValidPeriod("week", "2026-12-01")).toBe(false); // 화요일
    expect(isValidPeriod("week", "2026-02-30")).toBe(false);
    expect(isValidPeriod("month", "2026-12")).toBe(true);
    expect(isValidPeriod("day", "2026-12")).toBe(false);
  });
  it("이름표", () => {
    expect(periodLabel({ kind: "week", key: "2026-12-28" })).toBe("2026년 12/28~1/3");
    expect(periodLabel({ kind: "month", key: "2026-12" })).toBe("2026년 12월");
  });
  it("최근 n개 기간 정답률(답 없으면 null)", () => {
    const a = (iso: string, ok: boolean) => ({ isCorrect: ok, submittedAt: new Date(iso) });
    const m = periodRates([a("2026-10-03T00:00:00Z", true), a("2026-10-05T00:00:00Z", false), a("2026-08-10T00:00:00Z", true)], { kind: "month", key: "2026-10" }, 3);
    expect(m).toEqual([
      { key: "2026-08", label: "8월", rate: 100, total: 1 },
      { key: "2026-09", label: "9월", rate: null, total: 0 },
      { key: "2026-10", label: "10월", rate: 50, total: 2 },
    ]);
    const w = periodRates([a("2026-12-01T00:00:00Z", true), a("2026-11-25T00:00:00Z", false)], { kind: "week", key: "2026-11-30" }, 2);
    expect(w.map((x) => [x.label, x.rate])).toEqual([["11/23", 0], ["11/30", 100]]);
  });
});

describe("수학 분석", () => {
  const f = (ok: boolean, unit: string | null, type: string | null, difficulty: string | null) => ({ isCorrect: ok, unit, type, difficulty });
  const a = analyzeAnswers([
    f(true, "중2-1 일차함수", "기울기 구하기", "하"),
    f(false, "중2-1 일차함수", "그래프 해석", "상"),
    f(false, "중2-1 일차함수", "그래프 해석", "중"),
    f(true, "중2-1 연립방정식", "가감법", "중"),
    f(true, "중2-1 연립방정식", "가감법", "하"),
    f(false, "중2-1 부등식", "활용", "킬러"),
    f(true, null, null, null),
  ]);
  it("단원은 정답률 낮은 순, 단원 없는 문항은 '단원 미지정'", () => {
    expect(a.units.map((u) => [u.name, u.rate])).toEqual([
      ["중2-1 부등식", 0],
      ["중2-1 일차함수", 33],
      ["중2-1 연립방정식", 100],
      ["단원 미지정", 100],
    ]);
  });
  it("보완·강점은 2문항 이상 푼 단원만", () => {
    expect(a.weak.map((u) => u.name)).toEqual(["중2-1 일차함수"]);
    expect(a.strong.map((u) => u.name)).toEqual(["중2-1 연립방정식"]);
  });
  it("난이도 하→최상 순(예전 킬러는 최상), 자주 틀린 유형은 틀린 수 많은 순 3개까지", () => {
    expect(a.difficulties.map((d) => d.name)).toEqual(["하", "중", "상", "최상"]);
    expect(a.frequentWrong).toEqual([
      { name: "그래프 해석", wrong: 2, total: 2 },
      { name: "활용", wrong: 1, total: 1 },
    ]);
  });
});

const REPORT: StudentReport = {
  period: { kind: "month", key: "2026-10" },
  student: { id: "s1", name: "김하늘", grade: "중2", classes: ["중2 심화 A"] },
  assignments: {
    assigned: 3,
    submitted: 2,
    rate: 67,
    list: [
      { title: "10월 1주 단원평가", dueAt: "2026-10-07T00:00:00Z", submitted: true, score: 82, totalPoints: 100 },
      { title: "일차함수, \"그래프\" 집중", dueAt: null, submitted: true, score: 18, totalPoints: 20 },
      { title: "연립방정식 활용", dueAt: "2026-10-28T00:00:00Z", submitted: false, score: null, totalPoints: null },
    ],
  },
  accuracy: { rate: 74, correct: 74, total: 100, prevRate: 68, reviewing: 1 },
  trend: ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"].map((m, i) => ({ key: m, label: `${Number(m.slice(5))}월`, rate: i === 1 ? null : 60 + i * 3, total: 10 })),
  units: [
    { name: "중2-1 일차함수", correct: 5, total: 12, rate: 42 },
    { name: "중2-1 연립방정식", correct: 14, total: 18, rate: 78 },
    { name: "중2-1 식의 계산", correct: 19, total: 21, rate: 90 },
  ],
  types: [{ name: "그래프 해석", correct: 1, total: 6, rate: 17 }],
  difficulties: [
    { name: "하", correct: 30, total: 32, rate: 94 },
    { name: "상", correct: 8, total: 19, rate: 42 },
  ],
  weak: [{ name: "중2-1 일차함수", correct: 5, total: 12, rate: 42 }],
  strong: [{ name: "중2-1 식의 계산", correct: 19, total: 21, rate: 90 }],
  frequentWrong: [{ name: "그래프 해석", wrong: 5, total: 6 }],
  videos: { assigned: 6, completed: 4, watchedThisPeriod: 5 },
  wrongNotes: { created: 26, resolved: 15 },
  comments: ["일차함수 그래프에서 절편을 먼저 찾는 연습을 하고 있어요."],
};

describe("리포트 내보내기", () => {
  it("CSV: 엑셀용 BOM, 쉼표·따옴표 칸은 따옴표로 감싼다", () => {
    const csv = reportsToCsv([REPORT]);
    expect(csv.startsWith("\uFEFF이름,학년,반,기간")).toBe(true);
    const row = csv.split("\r\n")[1];
    expect(row).toContain("김하늘,중2,중2 심화 A,2026년 10월,3,2,67,74,68");
    expect(row).toContain("중2-1 일차함수 42%");
    expect(row).toContain("그래프 해석(5/6)");
    expect(row).toContain("4/6");
  });

  it("PDF: 학생마다 한 장(주간·월간)", async () => {
    const two = [REPORT, { ...REPORT, student: { ...REPORT.student, id: "s2", name: "이바다" } }];
    expect(countPdfPages(await renderToBuffer(<ParentReportPDF reports={two} />))).toBe(2);
    const week = { ...REPORT, period: { kind: "week" as const, key: "2026-11-30" } };
    expect(countPdfPages(await renderToBuffer(<ParentReportPDF reports={[week]} />))).toBe(1);
  });
});
