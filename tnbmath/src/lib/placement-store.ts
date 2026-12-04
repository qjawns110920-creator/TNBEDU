// 입학테스트 DB 읽기·저장(선생님 API와 응시 API가 함께 쓴다)
import { prisma } from "@/lib/db";
import { gradePlacement, piiCutoff, PII_RETENTION_DAYS, type PlacementItemMeta } from "@/lib/placement";

export function loadPlacement(id: string) {
  return prisma.placementTest.findUnique({
    where: { id },
    include: {
      worksheet: { include: { items: { orderBy: { number: "asc" } } } },
      answers: true,
    },
  });
}

export function itemMetas(items: { id: string; number: number; answer: string; points: number; choicesCount: number | null }[]): PlacementItemMeta[] {
  return items.map((it) => ({ id: it.id, number: it.number, answer: it.answer, points: it.points, choicesCount: it.choicesCount }));
}

// 채점해서 저장한다(이전 답은 지우고 새로). 제출되면 응시 코드는 더 못 쓰게 지운다.
export async function gradeAndStorePlacement(
  placementId: string,
  items: PlacementItemMeta[],
  answers: Map<string, { selected: string; timeSpentMs?: number | null }>
) {
  const g = gradePlacement(items, answers);
  const now = new Date();
  await prisma.$transaction([
    prisma.placementAnswer.deleteMany({ where: { placementTestId: placementId } }),
    prisma.placementAnswer.createMany({ data: g.rows.map((r) => ({ ...r, placementTestId: placementId })) }),
    prisma.placementTest.update({
      where: { id: placementId },
      data: {
        status: "submitted",
        submittedAt: now,
        accessCode: null,
        codeExpiresAt: null,
        score: g.score,
        totalPoints: g.totalPoints,
        correctCount: g.correctCount,
        itemCount: g.rows.length,
      },
    }),
  ]);
  return g;
}

// 보관 기간(6개월)이 지난 미등록 응시자의 이름·학교·연락처·메모를 지운다(점수·학년·문항별 답은 이름 없이 남김).
// 매일 새벽 자동 백업 뒤에 돈다(api/cron/backup). 지운 건수를 돌려준다.
export async function purgeExpiredPlacementPii(now = new Date(), days = PII_RETENTION_DAYS): Promise<number> {
  const before = piiCutoff(now, days);
  const res = await prisma.placementTest.updateMany({
    where: { studentId: null, piiDeletedAt: null, createdAt: { lt: before } },
    data: { name: null, school: null, parentPhone: null, memo: null, piiDeletedAt: now },
  });
  return res.count;
}
