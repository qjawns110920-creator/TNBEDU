// 학습지 목록(서버): 학습지마다 요약 줄·만든 사람을 붙인다
import { prisma } from "@/lib/db";
import { findMathType } from "@/lib/math-types";
import { worksheetSummary, type SummaryProblem } from "@/lib/worksheet-summary";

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
