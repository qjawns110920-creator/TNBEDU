import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import type { Difficulty } from "@/lib/difficulty";
import { detectChoicesCount } from "@/lib/math-worksheet";
import { pickByPlan } from "@/lib/worksheet-compose";
import { funnelText, parsePlanBody, planFunnel } from "@/lib/worksheet-plan";

// 학습지 만들기 1단계: 고른 유형·조건으로 문제를 고른다(저장하지 않음. 2단계 다듬기 화면에 담긴다)
// body: { typeCodes: 유형코드[], count, difficulties?: 난이도[], format?: all|choice|free, source?: all|no-past|past-only,
//         excludeClassId?: 반 id(그 반이 숙제로 받은 문제 빼기), excludeIds?: 이미 담은 문제 }
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const plan = parsePlanBody(await request.json().catch(() => null));
  if ("error" in plan) return NextResponse.json({ error: plan.error }, { status: 400 });

  const where: Record<string, unknown> = {};
  if (plan.typeCodes.length) where.typeCode = { in: plan.typeCodes };
  // 출처·형식은 여기서 거른다(DB의 NOT 조건은 출처 종류가 빈 문제까지 빼 버리므로)
  const rows = await prisma.mathProblem.findMany({
    where,
    select: { id: true, difficulty: true, dupKey: true, typeCode: true, problemLatex: true, sourceType: true },
    take: 5000,
  });
  const withChoice = rows.map((r) => ({ ...r, isChoice: detectChoicesCount(r.problemLatex) === 5 }));
  const candidates = withChoice.filter((r) => {
    if (plan.source === "past-only" && r.sourceType !== "기출") return false;
    if (plan.source === "no-past" && r.sourceType === "기출") return false;
    if (plan.format === "choice") return r.isChoice;
    if (plan.format === "free") return !r.isChoice;
    return true;
  });

  // 고른 반이 숙제로 받은 학습지의 문제(같은 문제의 다른 사본도 비교 글자로 뺀다)
  let classIds: string[] = [];
  let classKeys: string[] = [];
  if (plan.excludeClassId) {
    const items = await prisma.worksheetItem.findMany({
      where: { mathProblemId: { not: null }, worksheet: { assessments: { some: { assignments: { some: { classId: plan.excludeClassId } } } } } },
      select: { mathProblemId: true },
    });
    classIds = [...new Set(items.map((i) => i.mathProblemId!).filter(Boolean))];
    classKeys = classIds.length
      ? (await prisma.mathProblem.findMany({ where: { id: { in: classIds } }, select: { dupKey: true } })).map((p) => p.dupKey).filter((k): k is string => !!k)
      : [];
  }
  const already = plan.excludeIds.length
    ? (await prisma.mathProblem.findMany({ where: { id: { in: plan.excludeIds } }, select: { dupKey: true } })).map((p) => p.dupKey).filter((k): k is string => !!k)
    : [];

  const { ids, shortage, perType } = pickByPlan(candidates, {
    count: plan.count,
    typeCodes: plan.typeCodes,
    difficulties: plan.difficulties as Difficulty[],
    excludeIds: [...plan.excludeIds, ...classIds],
    excludeKeys: [...already, ...classKeys],
  });
  // 모자라면 어느 조건에서 줄었는지
  const excludedSet = new Set([...plan.excludeIds, ...classIds]);
  const excludedKeys = new Set([...already, ...classKeys]);
  const funnel =
    ids.length < plan.count
      ? funnelText(
          planFunnel(
            withChoice.map((r) => ({ sourceType: r.sourceType, difficulty: r.difficulty, isChoice: r.isChoice, excluded: excludedSet.has(r.id) || (!!r.dupKey && excludedKeys.has(r.dupKey)) })),
            plan
          )
        )
      : null;
  const full = ids.length ? await prisma.mathProblem.findMany({ where: { id: { in: ids } } }) : [];
  const byId = new Map(full.map((r) => [r.id, r]));
  return NextResponse.json({
    problems: ids.map((id) => byId.get(id)).filter(Boolean),
    shortage,
    perType,
    matched: candidates.length,
    excludedByClass: classIds.length,
    funnel,
  });
}
