import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { decodeMathImage, type MathImageInput } from "@/lib/math-image";
import { redrawFigure } from "@/lib/claude";

// 업로드 확인 목록용: 잘라 낸 그림을 AI가 SVG로 새로 그려 돌려준다(아직 저장하지 않음).
// body: { figure: Img, problemLatex?: string, note?: string } → { svg }
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const img = body?.figure as MathImageInput | undefined;
  const d = img ? decodeMathImage(img) : "그림이 없어요";
  if (typeof d === "string") return NextResponse.json({ error: d }, { status: 400 });
  try {
    const svg = await redrawFigure({
      base64: img!.base64,
      mediaType: d.mime as "image/png" | "image/jpeg",
      problemLatex: typeof body.problemLatex === "string" ? body.problemLatex : undefined,
      note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : undefined,
    });
    return NextResponse.json({ svg });
  } catch (e) {
    console.error("그림 새로 그리기 실패:", e);
    return NextResponse.json({ error: (e as Error).message || "그림 새로 그리기 실패" }, { status: 502 });
  }
}
