import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { isCategory } from "@/lib/worksheet-summary";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });

  const { id } = await params;
  const worksheet = await prisma.worksheet.findUnique({
    where: { id },
    include: {
      items: {
        include: { itemTags: { include: { tag: true } } },
        orderBy: { number: "asc" },
      },
    },
  });
  if (!worksheet) {
    return NextResponse.json({ error: "문제지를 찾을 수 없습니다" }, { status: 404 });
  }
  return NextResponse.json({ worksheet });
}

// 입학테스트용 표시·분류 바꾸기. body: { isPlacement?: boolean, category?: 분류 | null }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const data: { isPlacement?: boolean; category?: string | null } = {};
  if (typeof body.isPlacement === "boolean") data.isPlacement = body.isPlacement;
  if (body.category === null || body.category === "") data.category = null;
  else if (body.category !== undefined) {
    if (!isCategory(body.category)) return NextResponse.json({ error: "정해진 분류가 아니에요" }, { status: 400 });
    data.category = body.category;
  }
  if (Object.keys(data).length === 0) return NextResponse.json({ error: "바꿀 내용이 없습니다" }, { status: 400 });
  const worksheet = await prisma.worksheet.update({ where: { id }, data });
  return NextResponse.json({ worksheet });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });

  const { id } = await params;
  // 입학테스트 응시 기록이 있는 학습지는 지우지 않는다(결과지·등록 학생 기록이 이 학습지 문항을 쓴다)
  const placements = await prisma.placementTest.count({ where: { worksheetId: id } });
  if (placements > 0) {
    return NextResponse.json(
      { error: `입학테스트 응시 기록 ${placements}건이 있어 지울 수 없어요. 입학테스트용 표시만 끄면 목록에서 빠집니다.` },
      { status: 409 }
    );
  }
  await prisma.worksheet.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
