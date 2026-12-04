import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { CODE_TTL_MS, newAccessCode } from "@/lib/placement";

// 응시 코드 다시 만들기(3시간이 지났거나 태블릿을 바꿀 때). 제출한 응시에는 만들지 않는다.
// 이미 적은 이름·답은 그대로 두고, 이전 코드는 더 못 쓴다.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const t = await prisma.placementTest.findUnique({ where: { id }, select: { status: true, mode: true } });
  if (!t) return NextResponse.json({ error: "응시 기록이 없어요" }, { status: 404 });
  if (t.status === "submitted") return NextResponse.json({ error: "이미 제출한 응시예요" }, { status: 400 });
  if (t.mode !== "app") return NextResponse.json({ error: "종이 응시는 코드가 필요 없어요" }, { status: 400 });
  const test = await prisma.placementTest.update({
    where: { id },
    data: { accessCode: newAccessCode(), codeExpiresAt: new Date(Date.now() + CODE_TTL_MS) },
  });
  return NextResponse.json({ test });
}
