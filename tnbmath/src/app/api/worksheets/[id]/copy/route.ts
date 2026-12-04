import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";

// 학습지 복사: 문항·정답·배점·태그를 그대로 두고 제목에 "(복사)"를 붙인 새 학습지를 만든다.
// 입학테스트용 표시는 복사하지 않는다. 만든 사람은 복사한 선생님.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const src = await prisma.worksheet.findUnique({
    where: { id },
    include: { items: { orderBy: { number: "asc" }, include: { itemTags: { select: { tagId: true } } } } },
  });
  if (!src || src.deletedAt) return NextResponse.json({ error: "학습지를 찾을 수 없습니다" }, { status: 404 });
  const worksheet = await prisma.worksheet.create({
    data: {
      subject: src.subject,
      title: `${src.title} (복사)`,
      source: src.source,
      grade: src.grade,
      fileUrl: src.fileUrl,
      category: src.category,
      createdById: staff.sub,
      itemCount: src.items.length,
      items: {
        create: src.items.map((it) => ({
          number: it.number,
          answer: it.answer,
          points: it.points,
          choicesCount: it.choicesCount,
          mathProblemId: it.mathProblemId,
          itemTags: it.itemTags.length ? { create: it.itemTags.map((t) => ({ tagId: t.tagId })) } : undefined,
        })),
      },
    },
  });
  return NextResponse.json({ worksheet }, { status: 201 });
}
