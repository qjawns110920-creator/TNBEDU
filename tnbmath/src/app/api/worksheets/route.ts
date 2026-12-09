import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { answerText } from "@/lib/math-answer";
import { classScopeWhere, requireStaff } from "@/lib/api-auth";
import { loadWorksheetList } from "@/lib/worksheet-list";
import { isCategory } from "@/lib/worksheet-summary";
import { worksheetPoints } from "@/lib/worksheet-compose";

interface ItemInput {
  number: number;
  answer: string;
  choicesCount?: number | null;
  tagIds?: string[];
}

// 학습지 목록(요약 줄·만든 사람 포함). ?trash=1 이면 휴지통
export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  return NextResponse.json({ worksheets: await loadWorksheetList({ trash, classWhere: classScopeWhere(staff) }) });
}

// 문제지 생성: 파일 URL + 문항별 정답키(+태그)
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });

  const body = await request.json().catch(() => null);
  if (!body?.title?.trim() || !Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json(
      { error: "제목과 문항(정답키)은 필수입니다" },
      { status: 400 }
    );
  }

  const items: ItemInput[] = body.items;
  for (const it of items) {
    if (typeof it.number !== "number" || !String(it.answer ?? "").trim()) {
      return NextResponse.json(
        { error: "각 문항의 번호와 정답을 입력하세요" },
        { status: 400 }
      );
    }
  }

  // 배점은 서버가 정한다: 100점을 문항 수로 나누고 남는 점수는 뒷번호부터(난이도 정보 없음)
  const order = items.map((it, i) => ({ n: it.number, i })).sort((a, b) => a.n - b.n);
  const pts = worksheetPoints(order.map(() => null));
  const pointsOf = new Map(order.map((o, k) => [o.i, pts[k]]));

  const worksheet = await prisma.worksheet.create({
    data: {
      subject: "math",
      title: body.title.trim(),
      source: body.source?.trim() || null,
      grade: body.grade?.trim() || null,
      fileUrl: body.fileUrl?.trim() || null,
      category: isCategory(body.category) ? body.category : null,
      createdById: staff.sub,
      itemCount: items.length,
      items: {
        create: items.map((it, i) => ({
          number: it.number,
          answer: it.choicesCount === 5 ? String(it.answer).trim() : answerText(String(it.answer)),
          points: pointsOf.get(i) ?? 0,
          choicesCount: it.choicesCount ?? null,
          itemTags:
            it.tagIds && it.tagIds.length > 0
              ? { create: it.tagIds.map((tagId) => ({ tagId })) }
              : undefined,
        })),
      },
    },
    include: { _count: { select: { items: true } } },
  });

  return NextResponse.json({ worksheet }, { status: 201 });
}
