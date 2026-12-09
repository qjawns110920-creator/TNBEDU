// 쌍둥이·유사 후보를 DB에서 읽는 공통 부분(서버 전용). 같은 단원, 같은 소단원(유형 코드 앞부분),
// 같은 원본의 AI 변형만 읽는다(문제은행 전체를 읽지 않게).
import { prisma } from "@/lib/db";

export const TWIN_SELECT = {
  id: true,
  typeCode: true,
  unit: true,
  difficulty: true,
  grade: true,
  dupKey: true,
  variantOfId: true,
  figureImageId: true,
} as const;

type Target = { id: string; unit: string | null; typeCode: string | null; variantOfId: string | null };

export function candidateWhere(targets: Target[]) {
  const or: Record<string, unknown>[] = [];
  const units = [...new Set(targets.map((t) => t.unit).filter((u): u is string => !!u))];
  if (units.length) or.push({ unit: { in: units } });
  for (const pre of new Set(targets.map((t) => t.typeCode?.split("-").slice(0, 3).join("-")).filter((x): x is string => !!x)))
    or.push({ typeCode: { startsWith: pre } });
  const roots = [...new Set(targets.flatMap((t) => [t.id, t.variantOfId]).filter((x): x is string => !!x))];
  or.push({ variantOfId: { in: roots } }, { id: { in: roots } });
  return { OR: or };
}

export async function readCandidates(targets: Target[]) {
  return prisma.mathProblem.findMany({ where: candidateWhere(targets), select: TWIN_SELECT, take: 3000 });
}

// 고른 id들의 전체 문제(화면 미리보기·학습지에 담기용), 순서 유지
export async function fullProblems(ids: string[]) {
  if (!ids.length) return [];
  const rows = await prisma.mathProblem.findMany({ where: { id: { in: ids } }, omit: { dupKey: true, templateCode: true } });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => !!r);
}
