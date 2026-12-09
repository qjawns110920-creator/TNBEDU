import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { parseThemes } from "@/lib/book-plan";

// 책 한 권: 이름·표지 문구·단원 목록 + 단원마다 학습지 정보(이름·문항 수·휴지통 여부)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const book = await prisma.book.findUnique({ where: { id } });
  if (!book) return NextResponse.json({ error: "책을 찾을 수 없습니다" }, { status: 404 });
  const themes = parseThemes(book.themes);
  const sheets = await prisma.worksheet.findMany({
    where: { id: { in: themes.map((t) => t.worksheetId) } },
    select: { id: true, title: true, itemCount: true, deletedAt: true, grade: true },
  });
  const byId = new Map(sheets.map((s) => [s.id, s]));
  return NextResponse.json({
    book: { id: book.id, title: book.title, tagline: book.tagline ?? "", updatedAt: book.updatedAt },
    themes: themes.map((t) => {
      const s = byId.get(t.worksheetId);
      return {
        ...t,
        worksheet: s ? { title: s.title, itemCount: s.itemCount, grade: s.grade, inTrash: !!s.deletedAt } : null,
      };
    }),
  });
}

// 고치기: body { title?, tagline?, themes? }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const data: { title?: string; tagline?: string | null; themes?: string } = {};
  if (typeof body.title === "string") {
    const t = body.title.trim().slice(0, 80);
    if (!t) return NextResponse.json({ error: "책 이름을 적어 주세요" }, { status: 400 });
    data.title = t;
  }
  if (typeof body.tagline === "string") data.tagline = body.tagline.trim().slice(0, 120) || null;
  if (body.themes !== undefined) data.themes = JSON.stringify(parseThemes(body.themes));
  const exists = await prisma.book.findUnique({ where: { id }, select: { id: true } });
  if (!exists) return NextResponse.json({ error: "책을 찾을 수 없습니다" }, { status: 404 });
  await prisma.book.update({ where: { id }, data });
  return NextResponse.json({ ok: true });
}

// 지우기: 책(묶는 방법)만 지운다. 학습지·문제는 그대로.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  await prisma.book.deleteMany({ where: { id } });
  return NextResponse.json({ ok: true });
}
