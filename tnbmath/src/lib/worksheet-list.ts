// 학습지 목록(서버): 학습지마다 요약 줄·만든 사람을 붙인다
import { prisma } from "@/lib/db";
import { findMathType } from "@/lib/math-types";
import { TRASH_DAYS, worksheetSummary, type SummaryProblem } from "@/lib/worksheet-summary";

export interface WorksheetListRow {
  id: string;
  title: string;
  grade: string | null;
  category: string | null;
  fileUrl: string | null;
  isPlacement: boolean;
  itemCount: number;
  summary: string;
  createdAt: string;
  createdBy: string | null; // 만든 선생님 아이디(예전 학습지는 없음)
  deletedAt: string | null;
}

export async function loadWorksheetList(opts: { trash: boolean }): Promise<WorksheetListRow[]> {
  const worksheets = await prisma.worksheet.findMany({
    where: opts.trash ? { deletedAt: { not: null } } : { deletedAt: null },
    orderBy: opts.trash ? { deletedAt: "desc" } : { createdAt: "desc" },
    include: { items: { select: { mathProblemId: true } } },
  });
  const problemIds = [...new Set(worksheets.flatMap((w) => w.items.map((i) => i.mathProblemId)).filter((x): x is string => !!x))];
  const problems = problemIds.length
    ? await prisma.mathProblem.findMany({ where: { id: { in: problemIds } }, select: { id: true, difficulty: true, typeCode: true, unit: true } })
    : [];
  const byId = new Map<string, SummaryProblem>(
    problems.map((p) => [p.id, { difficulty: p.difficulty, typeCode: p.typeCode, unitName: findMathType(p.typeCode)?.unit.name ?? p.unit }])
  );
  const userIds = [...new Set(worksheets.map((w) => w.createdById).filter((x): x is string => !!x))];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, username: true } }) : [];
  const userName = new Map(users.map((u) => [u.id, u.username]));

  return worksheets.map((w) => ({
    id: w.id,
    title: w.title,
    grade: w.grade,
    category: w.category,
    fileUrl: w.fileUrl,
    isPlacement: w.isPlacement,
    itemCount: w.items.length,
    summary: worksheetSummary(
      w.items.length,
      w.items.map((i) => (i.mathProblemId ? byId.get(i.mathProblemId) : undefined)).filter((x): x is SummaryProblem => !!x)
    ),
    createdAt: w.createdAt.toISOString(),
    createdBy: w.createdById ? (userName.get(w.createdById) ?? null) : null,
    deletedAt: w.deletedAt ? w.deletedAt.toISOString() : null,
  }));
}

// 휴지통에서 완전히 지우기. 입학테스트 응시 기록이 있으면 지우지 않는다(결과지가 이 학습지 문항을 쓴다).
// 이미 낸 숙제는 남는다(학습지 연결만 비워짐).
export async function purgeWorksheet(id: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const placements = await prisma.placementTest.count({ where: { worksheetId: id } });
  if (placements > 0) return { ok: false, reason: `입학테스트 응시 기록 ${placements}건이 있어 완전히 지울 수 없어요.` };
  await prisma.worksheet.delete({ where: { id } });
  return { ok: true };
}

// 매일 백업 때: 휴지통에 30일 넘게 있던 학습지를 완전히 지운다.
// 숙제로 낸 적이 있는 학습지는 자동으로는 지우지 않는다(지난 숙제의 채점 화면이 이 학습지 문항을 쓴다).
// 입학테스트 기록이 있는 것도 그대로 둔다.
export async function purgeExpiredTrash(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - TRASH_DAYS * 24 * 3600_000);
  const old = await prisma.worksheet.findMany({ where: { deletedAt: { not: null, lte: before }, assessments: { none: {} } }, select: { id: true } });
  let n = 0;
  for (const w of old) if ((await purgeWorksheet(w.id)).ok) n++;
  return n;
}
