import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { loadByCode, NOT_FOUND } from "@/lib/placement-take";
import { effectiveFigureId } from "@/lib/figure-svg";
import { stripFigurePlaceholder } from "@/lib/math-worksheet";
import { studentImageUrls } from "@/lib/math-image-store";

// 계정 없는 응시 화면(/p/코드)이 문제를 받는 곳. 정답 없이 문제 본문·그림·선지 수만 보낸다.
// (교재 문제도 보여 준다: 학원 안에서 선생님이 연 기기로만 응시하므로 종이 시험지를 나눠 주는 것과 같다)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await loadByCode(code);
  if (!t) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  const ws = await prisma.worksheet.findUnique({
    where: { id: t.worksheetId },
    select: { title: true, grade: true, items: { orderBy: { number: "asc" }, select: { id: true, number: true, choicesCount: true, mathProblemId: true } } },
  });
  if (!ws) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  const problems = await prisma.mathProblem.findMany({
    where: { id: { in: ws.items.map((i) => i.mathProblemId).filter((x): x is string => !!x) } },
    select: { id: true, problemLatex: true, figureImageId: true, figureRedrawImageId: true, useFigureRedraw: true },
  });
  const byId = new Map(problems.map((p) => [p.id, { ...p, figureImageId: effectiveFigureId(p) }]));
  const figureUrl = await studentImageUrls(problems.map((p) => effectiveFigureId(p)).filter((x): x is string => !!x));
  return NextResponse.json({
    title: ws.title,
    grade: ws.grade,
    started: !!t.consentAt,
    name: t.name,
    items: ws.items.map((it) => {
      const p = it.mathProblemId ? byId.get(it.mathProblemId) : undefined;
      return {
        id: it.id,
        number: it.number,
        choicesCount: it.choicesCount,
        problemLatex: p ? (p.figureImageId ? stripFigurePlaceholder(p.problemLatex) : p.problemLatex) : null,
        figure: p?.figureImageId ? figureUrl.get(p.figureImageId) ?? null : null,
      };
    }),
  });
}
