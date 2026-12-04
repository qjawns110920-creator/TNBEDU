import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";

// 즐겨찾는 문제(★): 선생님마다 따로 둔다.
// GET → { ids: [문제 id…] }  ·  POST { problemId, on: true|false } → ★ 켜기/끄기
export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const rows = await prisma.problemFavorite.findMany({ where: { userId: staff.sub }, select: { problemId: true } });
  return NextResponse.json({ ids: rows.map((r) => r.problemId) });
}

export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const problemId = typeof body?.problemId === "string" ? body.problemId : "";
  if (!problemId || typeof body?.on !== "boolean") return NextResponse.json({ error: "problemId와 on이 필요해요" }, { status: 400 });
  const key = { userId_problemId: { userId: staff.sub, problemId } };
  if (body.on) {
    const exists = await prisma.mathProblem.findUnique({ where: { id: problemId }, select: { id: true } });
    if (!exists) return NextResponse.json({ error: "문제를 찾을 수 없습니다" }, { status: 404 });
    await prisma.problemFavorite.upsert({ where: key, create: { userId: staff.sub, problemId }, update: {} });
  } else {
    await prisma.problemFavorite.deleteMany({ where: { userId: staff.sub, problemId } });
  }
  return NextResponse.json({ ok: true, on: body.on });
}
