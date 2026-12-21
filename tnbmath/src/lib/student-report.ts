// 학부모 리포트(주간·월간): 기간(한국 시간) 동안의 과제·정답률·단원/유형/난이도·영상·오답 복습·선생님 한마디
import { prisma } from "@/lib/db";
import { findMathType } from "@/lib/math-types";
import {
  analyzeAnswers,
  periodRange,
  periodRates,
  periodTag,
  shiftPeriod,
  type AnswerFacts,
  type Period,
  type StudentReport,
} from "@/lib/report-format";

export { isValidPeriod, reportsToCsv, type Period, type StudentReport } from "@/lib/report-format";

const rate = (c: number, t: number) => (t > 0 ? Math.round((c / t) * 100) : null);
const TREND_N = 6;

// 학습지 문항 id → 단원·유형·난이도(문제은행 문제의 유형코드 기준, 없으면 문제에 적힌 단원)
async function itemFacts(itemIds: string[]): Promise<Map<string, Omit<AnswerFacts, "isCorrect">>> {
  const out = new Map<string, Omit<AnswerFacts, "isCorrect">>();
  if (!itemIds.length) return out;
  const items = await prisma.worksheetItem.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, mathProblemId: true },
  });
  const probIds = [...new Set(items.map((i) => i.mathProblemId).filter((x): x is string => !!x))];
  const probs = probIds.length
    ? await prisma.mathProblem.findMany({ where: { id: { in: probIds } }, select: { id: true, unit: true, typeCode: true, difficulty: true } })
    : [];
  const byId = new Map(probs.map((p) => [p.id, p]));
  for (const it of items) {
    const p = it.mathProblemId ? byId.get(it.mathProblemId) : undefined;
    const typ = findMathType(p?.typeCode);
    out.set(it.id, {
      unit: typ ? `${typ.course.name} ${typ.unit.name}` : p?.unit?.trim() || null,
      type: typ ? typ.type.name : null,
      difficulty: p?.difficulty ?? null,
    });
  }
  return out;
}

// 학생 여러 명의 한 기간 리포트
export async function loadStudentReports(studentIds: string[], period: Period): Promise<StudentReport[]> {
  const { start, end } = periodRange(period);
  const trendStart = periodRange(shiftPeriod(period, -(TREND_N - 1))).start;
  const tag = periodTag(period);

  const out: StudentReport[] = [];
  for (const id of studentIds) {
    const profile = await prisma.studentProfile.findUnique({
      where: { id },
      include: { enrollments: { where: { status: "active" }, include: { class: { select: { id: true, name: true } } } } },
    });
    if (!profile) continue;
    const classIds = profile.enrollments.map((e) => e.class.id);

    // 과제: 이 기간에 내주었거나 마감이 이 기간인 것(지정 학생 과제는 대상일 때만)
    const asgs = await prisma.assignment.findMany({
      where: {
        classId: { in: classIds },
        isBook: false, // 교재는 다 채점해야 반영되므로 숙제 목록에서 뺀다
        OR: [{ assignedAt: { gte: start, lt: end } }, { dueAt: { gte: start, lt: end } }],
      },
      include: { submissions: { where: { studentId: id }, orderBy: { submittedAt: "desc" }, take: 1 } },
      orderBy: { assignedAt: "asc" },
    });
    const mine = asgs.filter((a) => {
      if (!a.studentIds) return true;
      try {
        const ids = JSON.parse(a.studentIds) as string[];
        return !Array.isArray(ids) || ids.length === 0 || ids.includes(id);
      } catch {
        return true;
      }
    });
    const list = mine.map((a) => {
      const sub = a.submissions[0];
      return {
        title: a.title,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        submitted: !!sub?.submittedAt,
        score: sub?.submittedAt ? sub.score : null,
        totalPoints: sub?.submittedAt ? sub.totalPoints : null,
      };
    });
    const submittedCount = list.filter((x) => x.submitted).length;

    // 정답률: 제출 시각 기준, 최근 6개 기간
    const answers = await prisma.answer.findMany({
      where: { submission: { studentId: id, submittedAt: { gte: trendStart, lt: end } } },
      select: { refId: true, refType: true, isCorrect: true, needsReview: true, submission: { select: { submittedAt: true } } },
    });
    const flat = answers.map((a) => ({ ...a, submittedAt: a.submission.submittedAt! }));
    const trend = periodRates(flat, period, TREND_N);
    const now = flat.filter((a) => a.submittedAt >= start && a.submittedAt < end);
    const correct = now.filter((a) => a.isCorrect).length;

    // 단원·유형·난이도: 학습지 문항 → 문제은행 문제
    const facts = await itemFacts([...new Set(now.filter((a) => a.refType === "worksheet_item").map((a) => a.refId))]);
    const analysis = analyzeAnswers(
      now.map((a) => ({ isCorrect: a.isCorrect, ...(facts.get(a.refId) ?? { unit: null, type: null, difficulty: null }) }))
    );

    // 영상
    const vas = await prisma.videoAssignment.findMany({ where: { classId: { in: classIds } }, select: { videoId: true, createdAt: true } });
    const assignedIds = [...new Set(vas.filter((v) => v.createdAt < end).map((v) => v.videoId))];
    const progress = await prisma.watchProgress.findMany({ where: { studentId: id }, select: { videoId: true, completed: true, updatedAt: true } });
    const done = new Set(progress.filter((p) => p.completed && p.updatedAt < end).map((p) => p.videoId));

    // 오답 복습
    const notes = await prisma.wrongNote.findMany({ where: { studentId: id, createdAt: { gte: start, lt: end } }, select: { resolved: true } });

    // 선생님 한마디: 이 기간에 묶어 쓴 것 + (월간만) 기간 없이 이 달에 쓴 코멘트(학생 화면에서 쓴 것)
    const comments = await prisma.teacherComment.findMany({
      where: {
        studentId: id,
        OR: [
          { period: tag },
          ...(period.kind === "month" ? [{ period: null, scope: "overall", updatedAt: { gte: start, lt: end } }] : []),
        ],
      },
      orderBy: { updatedAt: "desc" },
      select: { body: true },
    });

    out.push({
      period,
      student: { id, name: profile.name, grade: profile.grade, classes: profile.enrollments.map((e) => e.class.name) },
      assignments: { assigned: list.length, submitted: submittedCount, rate: rate(submittedCount, list.length), list },
      accuracy: {
        rate: rate(correct, now.length),
        correct,
        total: now.length,
        prevRate: trend[trend.length - 2]?.rate ?? null,
        reviewing: now.filter((a) => a.needsReview).length,
      },
      trend,
      ...analysis,
      videos: {
        assigned: assignedIds.length,
        completed: assignedIds.filter((v) => done.has(v)).length,
        watchedThisPeriod: progress.filter((p) => p.updatedAt >= start && p.updatedAt < end).length,
      },
      wrongNotes: { created: notes.length, resolved: notes.filter((n) => n.resolved).length },
      comments: comments.map((c) => c.body),
    });
  }
  return out;
}
