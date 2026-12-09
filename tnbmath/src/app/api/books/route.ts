import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { parseThemes } from "@/lib/book-plan";

// 책 목록
export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const books = await prisma.book.findMany({ orderBy: { updatedAt: "desc" } });
  return NextResponse.json({
    books: books.map((b) => ({
      id: b.id,
      title: b.title,
      themeCount: parseThemes(b.themes).length,
      updatedAt: b.updatedAt,
    })),
  });
}

// 새 책: body { title }
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
  if (!title) return NextResponse.json({ error: "책 이름을 적어 주세요" }, { status: 400 });
  const book = await prisma.book.create({ data: { title, createdById: staff.sub } });
  return NextResponse.json({ book: { id: book.id } });
}
