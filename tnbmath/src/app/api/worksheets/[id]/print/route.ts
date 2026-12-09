import { effectiveFigureId } from "@/lib/figure-svg";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { findMathType } from "@/lib/math-types";
import { shortTypeName } from "@/lib/print-design";

function unitInfo(typeCode: string | null | undefined, unit: string | null | undefined) {
  const t = findMathType(typeCode);
  return {
    typeName: t ? shortTypeName(t.type.name) : null,
    courseName: t?.course.name ?? null,
    unitNo: t?.unit.no ?? null,
    unitName: t?.unit.name ?? unit ?? null,
  };
}

// 학습지 인쇄용 데이터: 문항 순서대로 문제은행 원문(LaTeX)·그림 id·정답
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;

  const worksheet = await prisma.worksheet.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      grade: true,
      source: true,
      items: { orderBy: { number: "asc" }, select: { number: true, answer: true, points: true, mathProblemId: true, choicesCount: true } },
    },
  });
  if (!worksheet) return NextResponse.json({ error: "학습지를 찾을 수 없습니다" }, { status: 404 });

  const ids = worksheet.items.map((it) => it.mathProblemId).filter((x): x is string => !!x);
  const problems = await prisma.mathProblem.findMany({
    where: { id: { in: ids } },
    select: { id: true, problemLatex: true, figureImageId: true, figureRedrawImageId: true, useFigureRedraw: true, solution: true, typeCode: true, unit: true },
  });
  // 그림은 "새 그림 쓰기"가 켜져 있으면 AI가 새로 그린 그림, 아니면 원본
  const byId = new Map(problems.map((p) => [p.id, { ...p, figureImageId: effectiveFigureId(p) }]));

  return NextResponse.json({
    worksheet: { id: worksheet.id, title: worksheet.title, grade: worksheet.grade, source: worksheet.source },
    // 문제은행에서 만든 학습지가 아니면(PDF 업로드형) 문항 본문이 없다 → 화면에서 안내
    items: worksheet.items.map((it) => {
      const p = it.mathProblemId ? byId.get(it.mathProblemId) : undefined;
      return {
        number: it.number,
        answer: it.answer,
        points: it.points,
        choicesCount: it.choicesCount, // 답안지: 객관식이면 선지 수
        problemLatex: p?.problemLatex ?? null,
        figureImageId: p?.figureImageId ?? null,
        solution: p?.solution ?? null,
        // 디자인 머리말·유형 표시용(유형코드표에서 찾고, 없으면 문제에 적힌 단원 글자만)
        ...unitInfo(p?.typeCode, p?.unit),
      };
    }),
  });
}
