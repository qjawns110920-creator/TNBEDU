import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { typeCodeFilter } from "@/lib/math-types";
import { difficultyWhere, normalizeDifficulty } from "@/lib/difficulty";

// 수학 문제 은행 목록 (필터: grade, unit, source, sourceType=기출·교재·자작, difficulty, type=유형·단원·과정 코드, q=검색, fav=1 내 ★만)
export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });

  const sp = new URL(request.url).searchParams;

  // ids=a,b,c: 고른 문제들을 그 순서대로(학습지 구성 화면에서 이어 오기)
  const idList = (sp.get("ids") ?? "").split(",").filter(Boolean).slice(0, 200);
  if (idList.length > 0) {
    const rows = await prisma.mathProblem.findMany({ where: { id: { in: idList } } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return NextResponse.json({ problems: idList.map((id) => byId.get(id)).filter(Boolean) });
  }
  const where: {
    grade?: string;
    unit?: string;
    difficulty?: string | { in: string[] };
    source?: { contains: string };
    sourceType?: string;
    problemLatex?: { contains: string };
    typeCode?: { equals: string } | { startsWith: string } | null;
    favorites?: { some: { userId: string } };
  } = {};
  if (sp.get("fav") === "1") where.favorites = { some: { userId: staff.sub } };
  if (sp.get("grade")) where.grade = sp.get("grade")!;
  if (sp.get("unit")) where.unit = sp.get("unit")!;
  const diff = normalizeDifficulty(sp.get("difficulty"));
  if (diff) where.difficulty = difficultyWhere(diff);
  if (sp.get("source")) where.source = { contains: sp.get("source")! };
  if (sp.get("sourceType")) where.sourceType = sp.get("sourceType")!;
  const type = sp.get("type");
  if (type === "none") where.typeCode = null; // 유형 미지정만
  else if (type) where.typeCode = typeCodeFilter(type);
  const q = sp.get("q");
  if (q) where.problemLatex = { contains: q };

  const problems = await prisma.mathProblem.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  // 필터용 distinct 값
  const all = await prisma.mathProblem.findMany({
    select: { grade: true, unit: true, source: true },
    take: 2000,
  });
  const grades = [...new Set(all.map((x) => x.grade).filter(Boolean))] as string[];
  const units = [...new Set(all.map((x) => x.unit).filter(Boolean))] as string[];
  const sources = [...new Set(all.map((x) => x.source).filter(Boolean))] as string[];

  return NextResponse.json({ problems, facets: { grades, units, sources } });
}
