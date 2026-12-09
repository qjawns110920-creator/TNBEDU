// 채점을 고친 뒤(선생님 정정·확인) 제출 점수·성취도·오답노트를 다시 맞춘다.
import { prisma } from "@/lib/db";
import { resolveClinicNotes } from "@/lib/wrong-clinic-server";
import { areaNamesForAnswers, computeBreakdown } from "@/lib/achievement";

// 오답노트 동기화: 맞으면 지우고, 틀리면(확인 대기 아님) 만든다
export async function syncWrongNote(answerId: string, studentId: string, isCorrect: boolean, needsReview = false) {
  if (isCorrect || needsReview) {
    await prisma.wrongNote.deleteMany({ where: { answerId } });
    return;
  }
  const exists = await prisma.wrongNote.findFirst({ where: { answerId } });
  if (!exists) await prisma.wrongNote.create({ data: { studentId, answerId } });
}

// 답안을 다시 모아 점수·맞은 수·성취도 스냅샷을 갱신
export async function recalcSubmission(submissionId: string) {
  const fresh = await prisma.answer.findMany({ where: { submissionId } });
  const score = fresh.reduce((s, a) => s + a.points, 0);
  const correctCount = fresh.filter((a) => a.isCorrect).length;
  const sub = await prisma.submission.update({
    where: { id: submissionId },
    data: { score, correctCount },
    select: { totalPoints: true },
  });
  const areaMap = await areaNamesForAnswers(fresh.map((a) => ({ refId: a.refId, refType: a.refType })));
  const breakdown = computeBreakdown(
    fresh.map((a) => ({ refId: a.refId, isCorrect: a.isCorrect })),
    areaMap
  );
  await prisma.achievementSnapshot.updateMany({
    where: { submissionId },
    data: { overallRate: breakdown.overall.rate, byArea: JSON.stringify(breakdown.areas) },
  });
  await resolveClinicNotes(submissionId); // 오답 클리닉 학습지면 다 맞힌 원래 오답을 복습 완료로
  return { score, correctCount, totalPoints: sub.totalPoints };
}
