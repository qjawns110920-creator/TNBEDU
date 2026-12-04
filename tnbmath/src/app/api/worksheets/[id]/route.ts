import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { isCategory } from "@/lib/worksheet-summary";
import { purgeWorksheet } from "@/lib/worksheet-list";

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

// 입학테스트용 표시·분류 바꾸기·휴지통에서 되살리기. body: { isPlacement?: boolean, category?: 분류 | null, restore?: true }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const data: { isPlacement?: boolean; category?: string | null; deletedAt?: null } = {};
  if (body.restore === true) data.deletedAt = null;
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

// 삭제 = 휴지통으로 옮기기(30일 뒤 자동으로 완전히 지움). ?permanent=1 이면 휴지통에 있는 것을 바로 완전히 지운다.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });

  const { id } = await params;
  const ws = await prisma.worksheet.findUnique({ where: { id }, select: { deletedAt: true } });
  if (!ws) return NextResponse.json({ error: "학습지를 찾을 수 없습니다" }, { status: 404 });

  if (request.nextUrl.searchParams.get("permanent") === "1") {
    if (!ws.deletedAt) return NextResponse.json({ error: "휴지통에 있는 학습지만 완전히 지울 수 있어요" }, { status: 400 });
    const r = await purgeWorksheet(id);
    if (!r.ok) return NextResponse.json({ error: r.reason }, { status: 409 });
    return NextResponse.json({ success: true });
  }
  await prisma.worksheet.update({ where: { id }, data: { deletedAt: new Date() } });
  return NextResponse.json({ success: true, trashed: true });
}
