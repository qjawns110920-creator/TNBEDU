import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { typeCodeFilter } from "@/lib/math-types";
import { SOURCE_TYPES } from "@/lib/content-policy";
import { DIFFICULTIES, pickProblems, type Difficulty } from "@/lib/worksheet-compose";

// 학습지 자동 만들기: 조건에 맞는 문제를 골라 돌려준다(저장하지 않음. 구성 화면에 담긴다)
// body: { type?: 유형·단원·과정 코드, unit?, grade?, sourceType?, count?, ratio?: {하,중하,중,상,최상}, excludeIds?: string[] }
const MAX_PICK = 100;

export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "잘못된 요청" }, { status: 400 });

  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const where: Record<string, unknown> = {};
  const type = str(body.type);
  if (type) where.typeCode = typeCodeFilter(type);
  if (str(body.unit)) where.unit = str(body.unit);
  if (str(body.grade)) where.grade = str(body.grade);
  const sourceType = str(body.sourceType);
  if (sourceType && (SOURCE_TYPES as readonly string[]).includes(sourceType)) where.sourceType = sourceType;

  const ratio: Partial<Record<Difficulty, number>> = {};
  for (const d of DIFFICULTIES) {
    const n = Number(body.ratio?.[d]);
    if (Number.isFinite(n) && n > 0) ratio[d] = Math.min(MAX_PICK, Math.floor(n));
  }
  const count = Math.min(MAX_PICK, Math.max(0, Math.floor(Number(body.count) || 0)));
  if (count === 0 && Object.keys(ratio).length === 0) {
    return NextResponse.json({ error: "문항 수나 난이도별 문항 수를 정해 주세요" }, { status: 400 });
  }
  const excludeIds: string[] = Array.isArray(body.excludeIds) ? body.excludeIds.filter((x: unknown) => typeof x === "string") : [];

  // 후보는 고르는 데 필요한 칸만 읽는다(읽기 비용)
  const candidates = await prisma.mathProblem.findMany({
    where,
    select: { id: true, difficulty: true, dupKey: true },
    take: 3000,
  });
  const excludeKeys = excludeIds.length
    ? (await prisma.mathProblem.findMany({ where: { id: { in: excludeIds.slice(0, 500) } }, select: { dupKey: true } }))
        .map((p) => p.dupKey)
        .filter((k): k is string => !!k)
    : [];
  const { ids, shortage } = pickProblems(candidates, { count, ratio, excludeIds, excludeKeys });
  const rows = ids.length ? await prisma.mathProblem.findMany({ where: { id: { in: ids } } }) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return NextResponse.json({ problems: ids.map((id) => byId.get(id)).filter(Boolean), shortage, matched: candidates.length });
}
