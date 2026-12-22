import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLectureTitle, parseLectureInput, planBulk, studentMaySee, youtubeId } from "@/lib/lecture-video";

describe("유튜브 링크 읽기", () => {
  it("여러 모양의 유튜브 주소에서 id를 꺼낸다", () => {
    const id = "dQw4w9WgXcQ";
    for (const u of [
      `https://youtu.be/${id}`,
      `https://youtu.be/${id}?si=abc`,
      `https://www.youtube.com/watch?v=${id}&t=30s`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/embed/${id}`,
      `https://www.youtube.com/live/${id}?feature=share`,
      ` https://youtube.com/watch?v=${id} `,
    ])
      expect(youtubeId(u), u).toBe(id);
  });
  it("유튜브가 아니거나 id가 이상하면 null", () => {
    for (const u of ["https://vimeo.com/123", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", "youtu.be/dQw4w9WgXcQ", "https://youtu.be/short", "https://www.youtube.com/watch?v=dQw4w9WgXcQ<x"])
      expect(youtubeId(u), u).toBeNull();
  });
});

describe("붙이기 입력 확인", () => {
  it("유튜브 링크는 표준 주소로 바꿔 저장", () => {
    expect(parseLectureInput({ url: "https://youtu.be/dQw4w9WgXcQ?si=x" })).toEqual({
      kind: "youtube",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      youtubeId: "dQw4w9WgXcQ",
    });
  });
  it("올린 파일은 upload-url이 만든 key 모양만", () => {
    expect(parseLectureInput({ r2Key: "videos/1700-abc123-lec.mp4" })).toEqual({ kind: "r2", key: "videos/1700-abc123-lec.mp4" });
    expect(parseLectureInput({ r2Key: "backups/db.sqlite" })).toHaveProperty("error");
    expect(parseLectureInput({ r2Key: "videos/../backups/x" })).toHaveProperty("error");
  });
  it("이미 올린 영상 고르기", () => {
    expect(parseLectureInput({ videoId: "v1" })).toEqual({ kind: "existing", videoId: "v1" });
  });
  it("아무것도 없거나 두 가지를 같이 주면 거절", () => {
    expect(parseLectureInput({})).toHaveProperty("error");
    expect(parseLectureInput(null)).toHaveProperty("error");
    expect(parseLectureInput({ url: "https://youtu.be/dQw4w9WgXcQ", videoId: "v1" })).toHaveProperty("error");
    expect(parseLectureInput({ url: "https://naver.com" })).toHaveProperty("error");
  });
});

describe("영상 제목", () => {
  it("교재 문제는 출처·쪽·문항 이름", () => {
    expect(defaultLectureTitle({ source: "LOGIN 중학수학3-1", sourcePage: 25, label: "대표 유형 009 예제", number: 1 })).toBe(
      "해설강의 · LOGIN 중학수학3-1 · 25쪽 대표 유형 009 예제"
    );
  });
  it("이름이 없으면 번호, 아무 정보도 없으면 '해설강의'", () => {
    expect(defaultLectureTitle({ source: "모의고사", sourcePage: null, label: null, number: 7 })).toBe("해설강의 · 모의고사 · 7번");
    expect(defaultLectureTitle({ source: null, sourcePage: null, label: null, number: null })).toBe("해설강의");
  });
});

describe("학생 공개 규칙", () => {
  it("푸는 중인 것만 있으면 안 보이고, 제출·채점이 하나라도 있으면 보인다", () => {
    expect(studentMaySee([])).toBe(false);
    expect(studentMaySee(["in_progress"])).toBe(false);
    for (const s of ["submitted", "graded", "grading"]) expect(studentMaySee(["in_progress", s])).toBe(true);
  });
});

describe("교재 쪽별 한꺼번에", () => {
  it("링크는 붙이기, 빈 칸은 빼기, 같은 문제가 두 번이면 앞의 것만", () => {
    const r = planBulk([
      { problemId: "a", url: "https://youtu.be/dQw4w9WgXcQ" },
      { problemId: "b", url: "  " },
      { problemId: "a", url: "" },
    ]);
    expect(r).toEqual({ attach: [{ problemId: "a", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", youtubeId: "dQw4w9WgXcQ" }], detach: ["b"] });
  });
  it("유튜브가 아닌 링크는 몇 번째 줄인지 알려 준다", () => {
    expect(planBulk([{ problemId: "a", url: "https://youtu.be/dQw4w9WgXcQ" }, { problemId: "b", url: "https://naver.com" }])).toEqual({
      error: "2번째 줄: 유튜브 영상 링크가 아니에요",
    });
  });
  it("비었거나 너무 많으면 거절", () => {
    expect(planBulk([])).toHaveProperty("error");
    expect(planBulk("x")).toHaveProperty("error");
    expect(planBulk(Array.from({ length: 301 }, (_, i) => ({ problemId: String(i), url: "" })))).toHaveProperty("error");
  });
});

// ── 학생에게 주는 목록: DB를 흉내 내서 규칙이 제대로 걸리는지 ──
const db = vi.hoisted(() => ({
  answers: [] as { refId: string; studentId: string; status: string }[],
  items: [] as { id: string; mathProblemId: string | null }[],
  problems: [] as { id: string; lectureVideoId: string | null }[],
  videos: [] as { id: string; title: string; provider: string; url: string }[],
}));
vi.mock("@/lib/r2", () => ({ isR2Configured: () => true, presignGet: async (k: string) => `https://signed/${k}` }));
vi.mock("@/lib/db", () => ({
  prisma: {
    answer: {
      findMany: async ({ where }: { where: { refId: { in: string[] }; submission: { studentId: string } } }) =>
        db.answers
          .filter((a) => where.refId.in.includes(a.refId) && a.studentId === where.submission.studentId)
          .map((a) => ({ refId: a.refId, submission: { status: a.status } })),
    },
    worksheetItem: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => db.items.filter((i) => where.id.in.includes(i.id) && i.mathProblemId),
    },
    mathProblem: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => db.problems.filter((p) => where.id.in.includes(p.id) && p.lectureVideoId),
    },
    video: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => db.videos.filter((v) => where.id.in.includes(v.id)) },
    watchProgress: { findMany: async () => [{ videoId: "v1", positionSec: 40, percent: 50, completed: false }] },
  },
}));
import { studentLectures } from "@/lib/lecture-video-server";

describe("학생 해설강의 목록", () => {
  beforeEach(() => {
    db.items = [
      { id: "i1", mathProblemId: "p1" },
      { id: "i2", mathProblemId: "p2" },
      { id: "i3", mathProblemId: "p1" },
      { id: "i4", mathProblemId: null },
    ];
    db.problems = [
      { id: "p1", lectureVideoId: "v1" },
      { id: "p2", lectureVideoId: null },
    ];
    db.videos = [{ id: "v1", title: "해설", provider: "r2", url: "videos/a.mp4" }];
    db.answers = [];
  });
  it("답을 낸 문항이고 영상이 붙어 있을 때만, R2는 서명 주소로", async () => {
    db.answers = [
      { refId: "i1", studentId: "s1", status: "graded" },
      { refId: "i2", studentId: "s1", status: "graded" },
      { refId: "i3", studentId: "s1", status: "in_progress" },
    ];
    const r = await studentLectures("s1", ["i1", "i2", "i3", "i4"]);
    expect(Object.keys(r)).toEqual(["i1"]);
    expect(r.i1).toEqual({ videoId: "v1", title: "해설", provider: "r2", url: "https://signed/videos/a.mp4", progress: { positionSec: 40, percent: 50, completed: false } });
  });
  it("다른 학생이 낸 답으로는 열리지 않는다", async () => {
    db.answers = [{ refId: "i1", studentId: "s2", status: "graded" }];
    expect(await studentLectures("s1", ["i1"])).toEqual({});
  });
  it("빈 목록이면 DB를 안 본다", async () => {
    expect(await studentLectures("s1", [])).toEqual({});
  });
});
