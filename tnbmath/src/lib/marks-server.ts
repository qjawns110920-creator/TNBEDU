// 문항마다 조금씩 채점하는 기록(선생님 터치 채점·교재 쪽 제출)의 점수·상태를 다시 맞춘다. 서버 전용.
// - 모든 문항을 채점하면 status "graded"(리포트·성취도에 반영), 그 전에는 "grading"(채점 중).
// - 성취도 스냅샷은 다 채점했을 때만 만든다(리포트는 채점이 끝난 것만 센다).
import { prisma } from "@/lib/db";
import { resolveClinicNotes } from "@/lib/wrong-clinic-server";
import { buildMetas, type AssignmentWithItems } from "@/lib/submission-grade";
import { areaNamesForAnswers, computeBreakdown } from "@/lib/achievement";
import { summarizeMarks } from "@/lib/teacher-marks";

export async function refreshMarkedSubmission(assignment: AssignmentWithItems, subId: string, studentId: string, submittedAt: Date | null) {
  const metas = buildMetas(assignment);
  const answers = await prisma.answer.findMany({ where: { submissionId: subId } });
  const summary = summarizeMarks(metas, answers);
  const status = summary.complete ? "graded" : "grading";
  await prisma.submission.update({
    where: { id: subId },
    data: {
      status,
      score: summary.score,
      totalPoints: summary.totalPoints,
      correctCount: summary.correctCount,
      itemCount: summary.itemCount,
      submittedAt: submittedAt ?? new Date(),
    },
  });
  await prisma.achievementSnapshot.deleteMany({ where: { submissionId: subId } });
  if (summary.complete) {
    const areaMap = await areaNamesForAnswers(answers.map((r) => ({ refId: r.refId, refType: r.refType })));
    const breakdown = computeBreakdown(
      answers.map((r) => ({ refId: r.refId, isCorrect: r.isCorrect })),
      areaMap
    );
    await prisma.achievementSnapshot.create({
      data: { studentId, submissionId: subId, subject: assignment.assessment.subject, overallRate: breakdown.overall.rate, byArea: JSON.stringify(breakdown.areas) },
    });
  }
  await resolveClinicNotes(subId); // 오답 클리닉 학습지면 다 맞힌 원래 오답을 복습 완료로
  return { summary, status };
}
