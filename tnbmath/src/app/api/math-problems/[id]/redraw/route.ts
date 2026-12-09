import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { redrawFigure } from "@/lib/claude";
import { svgToStoredImage } from "@/lib/figure-svg";
import { deleteMathImages, readMathImage, storeMathImage, STORAGE_UNAVAILABLE_MESSAGE } from "@/lib/math-image-store";

// 저장된 문제의 그림을 AI가 다시 그린다(원본 그림은 그대로). body: { note?: string }
// 새 그림은 선생님이 다시 확인해야 하므로 "새 그림 쓰기"는 꺼진 상태로 돌아간다.
export const maxDuration = 120;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const problem = await prisma.mathProblem.findUnique({
    where: { id },
    select: { problemLatex: true, figureImageId: true, figureRedrawImageId: true },
  });
  if (!problem) return NextResponse.json({ error: "문제를 찾을 수 없습니다" }, { status: 404 });
  if (!problem.figureImageId) return NextResponse.json({ error: "원본 그림이 없어요. 먼저 그림을 넣어 주세요" }, { status: 400 });

  const original = await readMathImage(problem.figureImageId);
  if (original?.mime === "image/svg+xml") return NextResponse.json({ error: "앱이 새로 그린 그림(AI 변형)이라 다시 그릴 필요가 없어요" }, { status: 400 });
  if (!original || !["image/png", "image/jpeg"].includes(original.mime)) {
    return NextResponse.json({ error: "원본 그림을 읽지 못했어요" }, { status: 500 });
  }
  let stored;
  try {
    const svg = await redrawFigure({
      base64: Buffer.from(original.bytes).toString("base64"),
      mediaType: original.mime as "image/png" | "image/jpeg",
      problemLatex: problem.problemLatex,
      note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : undefined,
    });
    stored = svgToStoredImage(svg);
    if (!stored) throw new Error("AI가 그린 그림을 쓸 수 없어요");
  } catch (e) {
    console.error("그림 다시 그리기 실패:", e);
    return NextResponse.json({ error: (e as Error).message || "그림 다시 그리기 실패" }, { status: 502 });
  }
  let imageId: string;
  try {
    imageId = await storeMathImage(stored);
  } catch (e) {
    const msg = (e as Error).message;
    return NextResponse.json({ error: msg }, { status: msg === STORAGE_UNAVAILABLE_MESSAGE ? 503 : 500 });
  }
  const updated = await prisma.mathProblem.update({
    where: { id },
    data: { figureRedrawImageId: imageId, useFigureRedraw: false },
  });
  if (problem.figureRedrawImageId) await deleteMathImages([problem.figureRedrawImageId]);
  return NextResponse.json({ problem: updated });
}
