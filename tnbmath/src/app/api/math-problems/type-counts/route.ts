import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";

// 유형코드별 문제 수(학습지 만들기 1단계의 단원·유형 나무 옆 숫자)
export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const rows = await prisma.mathProblem.groupBy({ by: ["typeCode"], _count: { _all: true } });
  const counts: Record<string, number> = {};
  let untyped = 0;
  for (const r of rows) {
    if (r.typeCode) counts[r.typeCode] = r._count._all;
    else untyped += r._count._all;
  }
  return NextResponse.json({ counts, untyped });
}
