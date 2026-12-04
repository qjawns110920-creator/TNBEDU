import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { variantRecord } from "@/lib/math-variant";

// 선생님이 확인한 변형 문제 하나를 문제은행에 저장한다(원본과 연결).
// body: { kind, check, edited, confirmed, problemLatex, answer, solution }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const original = await prisma.mathProblem.findUnique({
    where: { id },
    select: { id: true, source: true, sourceType: true, grade: true, unit: true, difficulty: true, typeCode: true },
  });
  if (!original) return NextResponse.json({ error: "원본 문제를 찾을 수 없습니다" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const r = variantRecord(original, body ?? {});
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const dup = await prisma.mathProblem.findFirst({ where: { dupKey: r.data.dupKey }, select: { id: true } });
  if (dup) return NextResponse.json({ error: "똑같은 문제가 이미 문제은행에 있어요." }, { status: 409 });
  const problem = await prisma.mathProblem.create({ data: r.data });
  return NextResponse.json({ problem });
}
