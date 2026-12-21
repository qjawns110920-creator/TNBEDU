import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { decodeMathImage, type MathImageInput } from "@/lib/math-image";
import { assertImageStorage, storeMathImage } from "@/lib/math-image-store";
import { duplicateKey } from "@/lib/math-duplicate";
import { svgToStoredImage } from "@/lib/figure-svg";
import { SOURCE_TYPES } from "@/lib/content-policy";
import { normalizeDifficulty } from "@/lib/difficulty";
import { fitAnswer } from "@/lib/math-answer-fill";

// 업로드로 인식한 문항 중 선생님이 고른 것 하나를 은행에 저장(문제 + 잘라 둔 원본·그림 함께).
// body: { source?, sourceType?, grade?, page?, problem: { number?, problemLatex, solution?, unit?, difficulty? },
//         crop?: Img, figure?: Img, figureRedraw?: string(SVG), useFigureRedraw?: boolean,
//         answer?: 정답지에서 읽은 정답(answerSource "정답지"로 저장) }
// 한 번에 한 문항씩 보낸다(요청 크기 제한 4.5MB 안에 그림 두 장이 들어가게).

// 출처 종류는 정해진 값만. 없으면 출처가 있을 때 기출로 본다
function sourceTypeOf(v: string | null, source: string | null): string | null {
  if (v && (SOURCE_TYPES as readonly string[]).includes(v)) return v;
  return source ? "기출" : null;
}

export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const p = body?.problem;
  const problemLatex = typeof p?.problemLatex === "string" ? p.problemLatex.trim() : "";
  if (!problemLatex) return NextResponse.json({ error: "문제 본문이 비어 있어요" }, { status: 400 });

  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const images: { kind: "crop" | "figure"; data: Exclude<ReturnType<typeof decodeMathImage>, string> }[] = [];
  for (const kind of ["crop", "figure"] as const) {
    const img = body[kind] as MathImageInput | undefined;
    if (!img) continue;
    const d = decodeMathImage(img);
    if (typeof d === "string") return NextResponse.json({ error: `${kind}: ${d}` }, { status: 400 });
    images.push({ kind, data: d });
  }

  // AI가 새로 그린 그림(SVG). 원본 그림이 있을 때만 받는다. 브라우저가 보낸 글자도 다시 정리한다
  let redraw: ReturnType<typeof svgToStoredImage> = null;
  if (typeof body.figureRedraw === "string" && images.some((i) => i.kind === "figure")) {
    redraw = svgToStoredImage(body.figureRedraw);
    if (!redraw) return NextResponse.json({ error: "새로 그린 그림 형식이 올바르지 않아요" }, { status: 400 });
  }

  if (images.length > 0) {
    try {
      assertImageStorage();
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 503 });
    }
  }

  const source = text(body.source);
  const problem = await prisma.$transaction(async (tx) => {
    const ids: { cropImageId?: string; figureImageId?: string; figureRedrawImageId?: string; useFigureRedraw?: boolean } = {};
    for (const img of images) {
      const imageId = await storeMathImage(img.data, tx);
      if (img.kind === "crop") ids.cropImageId = imageId;
      else ids.figureImageId = imageId;
    }
    if (redraw) {
      ids.figureRedrawImageId = await storeMathImage(redraw, tx);
      ids.useFigureRedraw = body.useFigureRedraw === true;
    }
    const difficulty = text(p.difficulty);
    const answer = text(body.answer);
    return tx.mathProblem.create({
      data: {
        source,
        sourceType: sourceTypeOf(text(body.sourceType), source),
        grade: text(body.grade),
        unit: text(p.unit),
        difficulty: normalizeDifficulty(difficulty),
        number: Number.isInteger(p.number) ? p.number : null,
        problemLatex,
        dupKey: duplicateKey(problemLatex),
        solution: text(p.solution),
        ...(answer ? { answer: fitAnswer(answer, problemLatex, true), answerSource: "정답지" } : {}),
        sourcePage: Number.isInteger(body.page) && body.page > 0 ? body.page : null,
        ...ids,
      },
    });
  });
  return NextResponse.json({ problem }, { status: 201 });
}
