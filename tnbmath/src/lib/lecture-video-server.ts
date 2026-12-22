// 문제 해설강의 — DB를 쓰는 부분. 규칙은 lecture-video.ts
import { prisma } from "@/lib/db";
import { findInBatches } from "@/lib/db-batch";
import { isR2Configured, presignGet } from "@/lib/r2";
import { LECTURE_PURPOSE, defaultLectureTitle, studentMaySee, type LectureInput } from "@/lib/lecture-video";

export interface LectureView {
  videoId: string;
  title: string;
  provider: string; // youtube | r2 | url
  url: string; // 바로 재생할 주소(R2는 1시간짜리 주소)
  progress?: { positionSec: number; percent: number; completed: boolean } | null; // 학생: 이어 보기
}

type VideoRow = { id: string; title: string; provider: string; url: string };

async function playable(v: VideoRow): Promise<LectureView> {
  let url = v.url;
  if (v.provider === "r2" && isR2Configured()) {
    try {
      url = await presignGet(v.url);
    } catch {
      /* 주소를 못 만들면 key 그대로(재생은 안 된다) */
    }
  }
  return { videoId: v.id, title: v.title, provider: v.provider, url };
}

const videoSelect = { id: true, title: true, provider: true, url: true } as const;

// 같은 유튜브 영상을 여러 문제에 붙이면 영상 하나를 같이 쓴다
async function findOrCreateYoutube(url: string, title: string) {
  const had = await prisma.video.findFirst({ where: { purpose: LECTURE_PURPOSE, provider: "youtube", url }, select: videoSelect });
  if (had) return had;
  return prisma.video.create({ data: { subject: "math", purpose: LECTURE_PURPOSE, provider: "youtube", url, title }, select: videoSelect });
}

// 선생님: 한 문제의 해설강의(없으면 null)
export async function lectureOfProblem(problemId: string): Promise<LectureView | null | "no-problem"> {
  const p = await prisma.mathProblem.findUnique({ where: { id: problemId }, select: { lectureVideoId: true } });
  if (!p) return "no-problem";
  if (!p.lectureVideoId) return null;
  const v = await prisma.video.findUnique({ where: { id: p.lectureVideoId }, select: videoSelect });
  return v ? playable(v) : null;
}

// 선생님: 한 문제에 붙이기(이미 있으면 바꾸기)
export async function attachLecture(problemId: string, input: LectureInput, title?: string) {
  const p = await prisma.mathProblem.findUnique({
    where: { id: problemId },
    select: { id: true, source: true, sourcePage: true, label: true, number: true },
  });
  if (!p) return { error: "문제를 찾을 수 없어요", status: 404 } as const;
  const name = (title?.trim() || defaultLectureTitle(p)).slice(0, 120);
  let video: VideoRow | null;
  if (input.kind === "existing") {
    video = await prisma.video.findUnique({ where: { id: input.videoId }, select: videoSelect });
    if (!video) return { error: "고른 영상을 찾을 수 없어요", status: 404 } as const;
  } else if (input.kind === "youtube") {
    video = await findOrCreateYoutube(input.url, name);
  } else {
    video = await prisma.video.create({ data: { subject: "math", purpose: LECTURE_PURPOSE, provider: "r2", url: input.key, title: name }, select: videoSelect });
  }
  await prisma.mathProblem.update({ where: { id: p.id }, data: { lectureVideoId: video.id } });
  return { lecture: await playable(video) } as const;
}

// 선생님: 빼기(영상 자체는 남겨 둔다 — 다른 문제에 다시 고를 수 있게)
export async function detachLecture(problemId: string) {
  const r = await prisma.mathProblem.updateMany({ where: { id: problemId }, data: { lectureVideoId: null } });
  return r.count > 0;
}

// 선생님: 여러 문제 한꺼번에(유튜브 링크만)
export async function bulkLectures(plan: { attach: { problemId: string; url: string }[]; detach: string[] }) {
  const ids = [...plan.attach.map((a) => a.problemId), ...plan.detach];
  const problems = await prisma.mathProblem.findMany({
    where: { id: { in: ids } },
    select: { id: true, source: true, sourcePage: true, label: true, number: true },
  });
  const byId = new Map(problems.map((p) => [p.id, p]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) return { error: `찾을 수 없는 문제가 ${missing.length}개 있어요. 화면을 새로 고쳐 주세요`, status: 404 } as const;
  let attached = 0;
  for (const a of plan.attach) {
    const v = await findOrCreateYoutube(a.url, defaultLectureTitle(byId.get(a.problemId)!));
    await prisma.mathProblem.update({ where: { id: a.problemId }, data: { lectureVideoId: v.id } });
    attached++;
  }
  const detached = plan.detach.length
    ? (await prisma.mathProblem.updateMany({ where: { id: { in: plan.detach } }, data: { lectureVideoId: null } })).count
    : 0;
  return { attached, detached } as const;
}

// 선생님 화면 목록용: 문제 id들 → 영상 있음 여부(재생 주소는 누를 때 받는다)
export async function lectureFlags(problemIds: string[]): Promise<Record<string, string>> {
  if (!problemIds.length) return {};
  const rows = await findInBatches(problemIds, (chunk) =>
    prisma.mathProblem.findMany({ where: { id: { in: chunk }, lectureVideoId: { not: null } }, select: { id: true, lectureVideoId: true } })
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.lectureVideoId!]));
}

// 쪽별 한꺼번에 화면용: 문제 id → 지금 붙은 영상(유튜브면 링크를 칸에 미리 채운다)
export async function lectureDetails(problemIds: string[]) {
  const flags = await lectureFlags(problemIds);
  const ids = [...new Set(Object.values(flags))];
  const videos = ids.length ? await prisma.video.findMany({ where: { id: { in: ids } }, select: videoSelect }) : [];
  const byId = new Map(videos.map((v) => [v.id, v]));
  const out: Record<string, { videoId: string; provider: string; url: string; title: string }> = {};
  for (const [pid, vid] of Object.entries(flags)) {
    const v = byId.get(vid);
    if (v) out[pid] = { videoId: v.id, provider: v.provider, url: v.provider === "youtube" ? v.url : "", title: v.title };
  }
  return out;
}

// 선생님 채점 화면용: 그 학생의 시청 기록(영상 id → 본 비율·다 봄)
export async function watchedBy(studentId: string, videoIds: string[]) {
  if (!videoIds.length) return {};
  const rows = await prisma.watchProgress.findMany({
    where: { studentId, videoId: { in: [...new Set(videoIds)] } },
    select: { videoId: true, percent: true, completed: true },
  });
  return Object.fromEntries(rows.map((r) => [r.videoId, { percent: r.percent, completed: r.completed }]));
}

// 고르기용: 이미 올린 해설강의 영상 목록(최근 것부터)
export async function listLectureVideos(limit = 200) {
  return prisma.video.findMany({
    where: { purpose: LECTURE_PURPOSE },
    select: { id: true, title: true, provider: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

// 영상을 지울 때: 그 영상을 붙인 문제들을 비운다(관계가 아니라 글자 칸이라 DB가 자동으로 안 비움)
export async function clearLectureLinks(videoId: string) {
  await prisma.mathProblem.updateMany({ where: { lectureVideoId: videoId }, data: { lectureVideoId: null } });
}

// 학생: 학습지 문항(WorksheetItem) id들 → 볼 수 있는 해설강의.
// 그 학생이 그 문항에 낸 답이 있고(제출·채점된 것) 문항의 원본 문제에 영상이 붙어 있을 때만 준다
export async function studentLectures(studentId: string, itemIds: string[]): Promise<Record<string, LectureView>> {
  const ids = [...new Set(itemIds)].slice(0, 500);
  if (!ids.length) return {};
  const answers = await findInBatches(ids, (chunk) =>
    prisma.answer.findMany({
      where: { refType: "worksheet_item", refId: { in: chunk }, submission: { studentId } },
      select: { refId: true, submission: { select: { status: true } } },
    })
  );
  const statuses = new Map<string, string[]>();
  for (const a of answers) statuses.set(a.refId, [...(statuses.get(a.refId) ?? []), a.submission.status]);
  const okItems = ids.filter((id) => studentMaySee(statuses.get(id) ?? []));
  if (!okItems.length) return {};
  const items = await findInBatches(okItems, (chunk) =>
    prisma.worksheetItem.findMany({ where: { id: { in: chunk }, mathProblemId: { not: null } }, select: { id: true, mathProblemId: true } })
  );
  const flags = await lectureFlags(items.map((i) => i.mathProblemId!));
  const videoIds = [...new Set(Object.values(flags))];
  if (!videoIds.length) return {};
  const videos = await prisma.video.findMany({ where: { id: { in: videoIds } }, select: videoSelect });
  const views = new Map<string, LectureView>();
  for (const v of videos) views.set(v.id, await playable(v));
  const progress = await prisma.watchProgress.findMany({
    where: { studentId, videoId: { in: videoIds } },
    select: { videoId: true, positionSec: true, percent: true, completed: true },
  });
  const progOf = new Map(progress.map((p) => [p.videoId, { positionSec: p.positionSec, percent: p.percent, completed: p.completed }]));
  const out: Record<string, LectureView> = {};
  for (const it of items) {
    const v = views.get(flags[it.mathProblemId!]);
    if (v) out[it.id] = { ...v, progress: progOf.get(v.videoId) ?? null };
  }
  return out;
}

// 학생 시청 기록 저장 허락: 이 해설강의가 붙은 문항 중 그 학생이 답을 낸(제출·채점된) 것이 있나
export async function studentMayWatchLecture(studentId: string, videoId: string): Promise<boolean> {
  const problems = await prisma.mathProblem.findMany({ where: { lectureVideoId: videoId }, select: { id: true }, take: 3000 });
  if (!problems.length) return false;
  const items = await findInBatches(
    problems.map((p) => p.id),
    (chunk) => prisma.worksheetItem.findMany({ where: { mathProblemId: { in: chunk } }, select: { id: true } })
  );
  if (!items.length) return false;
  const answers = await findInBatches(
    items.map((i) => i.id),
    (chunk) =>
      prisma.answer.findMany({
        where: { refType: "worksheet_item", refId: { in: chunk }, submission: { studentId } },
        select: { submission: { select: { status: true } } },
        take: 50,
      })
  );
  return studentMaySee(answers.map((a) => a.submission.status));
}
