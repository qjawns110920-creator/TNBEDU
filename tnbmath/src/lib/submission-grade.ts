// 과제 채점·저장(학생 앱 제출과 선생님의 종이 답 입력이 같은 규칙을 쓴다)
import { prisma } from "@/lib/db";
import { resolveClinicNotes } from "@/lib/wrong-clinic-server";
import { isAnswerCorrect } from "@/lib/grading";
import { gradeFreeAnswer } from "@/lib/math-answer";
import { areaNamesForAnswers, computeBreakdown } from "@/lib/achievement";

interface AnswerRow {
  refType: string;
  refId: string;
  selected: string;
  isCorrect: boolean;
  points: number;
  feedback?: string | null;
  needsReview: boolean;
}

// 응답용 문항별 결과(맞음/틀림/정답/획득점수/피드백)
export interface ResultItem {
  refId: string;
  label: string;
  order: number;
  selected: string;
  correct: string; // 표시용 정답(서술형은 "")
  isCorrect: boolean;
  points: number;
  maxPoints: number;
  writing: boolean;
  feedback: string | null;
  review: boolean; // 선생님 확인을 기다리는 답(학생 앱에 "확인 중"으로 보인다)
  explanation: string | null; // 틀린 문항에만 실어 준다(결과 화면에서 바로 복습)
}

export type AssignmentWithItems = NonNullable<
  Awaited<ReturnType<typeof loadAssignment>>
>;

export function loadAssignment(assignmentId: string) {
  return prisma.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      assessment: {
        include: {
          worksheet: { include: { items: { orderBy: { number: "asc" } } } },
        },
      },
    },
  });
}

// 문항 메타(공통): 정답·배점·표시라벨
export interface Meta {
  refId: string;
  refType: string;
  label: string;
  order: number;
  correct: string;
  maxPoints: number;
  writing: boolean;
  choice: boolean; // 번호로 고르는 객관식(종이 답 입력에서 숫자 한 글자로 받는다)
  explanation: string | null;
}

export function buildMetas(assignment: AssignmentWithItems): Meta[] {
  const items = assignment.assessment.worksheet?.items ?? [];
  return items.map((it) => ({
    refId: it.id,
    refType: "worksheet_item",
    label: `${it.number}번`,
    order: it.number,
    correct: it.answer,
    maxPoints: it.points,
    writing: false,
    choice: it.choicesCount != null,
    explanation: null,
  }));
}

// 저장된 채점 결과(제출본)를 문항별 결과로 재구성 (재채점 없이 조회용)
export function reconstructResults(
  metas: Meta[],
  answers: {
    refId: string;
    selected: string;
    isCorrect: boolean;
    points: number;
    feedback: string | null;
    needsReview?: boolean;
  }[]
): ResultItem[] {
  const byRef = new Map(answers.map((a) => [a.refId, a]));
  return metas.map((m) => {
    const a = byRef.get(m.refId);
    return {
      refId: m.refId,
      label: m.label,
      order: m.order,
      selected: a?.selected ?? "",
      correct: m.correct,
      isCorrect: a?.isCorrect ?? false,
      points: a?.points ?? 0,
      maxPoints: m.maxPoints,
      writing: m.writing,
      feedback: a?.feedback ?? null,
      review: a?.needsReview ?? false,
      explanation: a && !a.isCorrect ? m.explanation : null,
    };
  });
}

export function resultPayload(
  submission: {
    id: string;
    score: number;
    totalPoints: number;
    correctCount: number;
    itemCount: number;
  },
  results: ResultItem[],
  alreadySubmitted: boolean
) {
  return {
    submissionId: submission.id,
    score: submission.score,
    totalPoints: submission.totalPoints,
    correctCount: submission.correctCount,
    itemCount: submission.itemCount,
    rate:
      submission.totalPoints > 0
        ? Math.round((submission.score / submission.totalPoints) * 100)
        : 0,
    results,
    alreadySubmitted,
  };
}

// 답을 채점해 제출 기록·성취도·오답노트를 남긴다.
// selectedByRef: 문항 refId → 고른 답
export async function gradeAndSave(
  assignment: AssignmentWithItems,
  studentId: string,
  selectedByRef: Map<string, string>
) {
  const metas = buildMetas(assignment);

  let score = 0;
  let totalPoints = 0;
  let correctCount = 0;
  const answerRows: AnswerRow[] = [];
  const results: ResultItem[] = [];

  for (const meta of metas) {
    totalPoints += meta.maxPoints;
    const selected = (selectedByRef.get(meta.refId) ?? "").trim();
    // 객관식: 번호 비교(①/1/(1) 같은 표기 차이는 같게 본다)
    // 주관식: 값 비교(1/2 = 0.5, 2√3 = √12, x(x+2) = x²+2x …). 판단할 수 없으면 선생님 확인
    const grade = meta.choice
      ? isAnswerCorrect(selected, meta.correct)
        ? "correct"
        : "wrong"
      : gradeFreeAnswer(selected, meta.correct);
    const isCorrect = grade === "correct";
    const needsReview = grade === "review";
    const points = isCorrect ? meta.maxPoints : 0;
    const feedback: string | null = needsReview ? "선생님 확인 필요" : null;

    score += points;
    if (isCorrect) correctCount++;
    answerRows.push({
      refType: meta.refType,
      refId: meta.refId,
      selected,
      isCorrect,
      points,
      feedback,
      needsReview,
    });
    results.push({
      refId: meta.refId,
      label: meta.label,
      order: meta.order,
      selected,
      correct: meta.correct,
      isCorrect,
      points,
      maxPoints: meta.maxPoints,
      writing: meta.writing,
      feedback,
      review: needsReview,
      explanation: isCorrect ? null : meta.explanation,
    });
  }

  const submission = await prisma.submission.create({
    data: {
      studentId: studentId,
      assignmentId: assignment.id,
      submittedAt: new Date(),
      status: "graded",
      score,
      totalPoints,
      correctCount,
      itemCount: answerRows.length,
      answers: { create: answerRows },
    },
  });

  // 성취도 스냅샷
  const areaMap = await areaNamesForAnswers(
    answerRows.map((r) => ({ refId: r.refId, refType: r.refType }))
  );
  const breakdown = computeBreakdown(
    answerRows.map((r) => ({ refId: r.refId, isCorrect: r.isCorrect })),
    areaMap
  );
  await prisma.achievementSnapshot.create({
    data: {
      studentId: studentId,
      submissionId: submission.id,
      subject: assignment.assessment.subject,
      overallRate: breakdown.overall.rate,
      byArea: JSON.stringify(breakdown.areas),
    },
  });

  // 오답노트 자동 생성
  const wrongAnswers = await prisma.answer.findMany({
    // 선생님 확인을 기다리는 답은 확인 뒤(틀림이면) 오답노트에 넣는다
    where: { submissionId: submission.id, isCorrect: false, needsReview: false },
    select: { id: true },
  });
  if (wrongAnswers.length > 0) {
    await prisma.wrongNote.createMany({
      data: wrongAnswers.map((a) => ({
        studentId: studentId,
        answerId: a.id,
      })),
    });
  }

  await resolveClinicNotes(submission.id); // 오답 클리닉 학습지면 다 맞힌 원래 오답을 복습 완료로
  return resultPayload(submission, results, false);
}
