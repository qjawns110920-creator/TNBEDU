import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { rankSimilar } from "@/lib/worksheet-compose";

// 비슷한 문제 찾기: 같은 유형 > 같은 소단원·단원 순. GET ?id=&exclude=a,b&limit=
export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const sp = new URL(request.url).searchParams;
  const id = sp.get("id");
  if (!id) return NextResponse.json({ error: "문제 id가 필요해요" }, { status: 400 });
  const exclude = (sp.get("exclude") ?? "").split(",").filter(Boolean);
  const limit = Math.min(20, Math.max(1, Number(sp.get("limit")) || 5));

  const select = { id: true, typeCode: true, unit: true, difficulty: true, grade: true, dupKey: true } as const;
  const target = await prisma.mathProblem.findUnique({ where: { id }, select });
  if (!target) return NextResponse.json({ error: "문제를 찾을 수 없어요" }, { status: 404 });

  // 후보: 같은 단원이거나 같은 소단원(유형 코드 앞부분)인 문제만 읽는다
  const or: Record<string, unknown>[] = [];
  if (target.unit) or.push({ unit: target.unit });
  if (target.typeCode) or.push({ typeCode: { startsWith: target.typeCode.split("-").slice(0, 3).join("-") } });
  if (or.length === 0) return NextResponse.json({ problems: [], reason: "단원이나 유형이 없는 문제라 비슷한 문제를 찾을 수 없어요. 문제를 고쳐 단원·유형을 넣어 주세요." });
  const candidates = await prisma.mathProblem.findMany({ where: { OR: or }, select, take: 2000 });
  const ranked = rankSimilar(target, candidates, [id, ...exclude], limit);
  const rows = ranked.length ? await prisma.mathProblem.findMany({ where: { id: { in: ranked.map((r) => r.id) } } }) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return NextResponse.json({ problems: ranked.map((r) => byId.get(r.id)).filter(Boolean) });
}
