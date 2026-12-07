import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";

// 그림 일괄 점검용 목록: 원본 이미지와 그림이 둘 다 있는 문제(최근 것부터). ?source= 로 출처 하나만.
// 점검(자동 맞추기)은 브라우저에서 하고, 바꾸기는 기존 /api/math-problems/[id]/images 로 한다.
const MAX = 2000;

export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const source = new URL(request.url).searchParams.get("source")?.trim() || undefined;
  const problems = await prisma.mathProblem.findMany({
    where: { cropImageId: { not: null }, figureImageId: { not: null }, ...(source ? { source } : {}) },
    select: {
      id: true,
      source: true,
      number: true,
      cropImageId: true,
      figureImageId: true,
      figureRedrawImageId: true,
      useFigureRedraw: true,
    },
    orderBy: { createdAt: "desc" },
    take: MAX,
  });
  return NextResponse.json({ problems, limited: problems.length === MAX });
}
