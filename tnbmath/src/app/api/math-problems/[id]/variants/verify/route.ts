import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { variantAi } from "@/lib/claude";
import { pngFromDataUrl, rawVariantFrom, verifyFigureVariants, type RawVariant, type VariantImage } from "@/lib/math-variant";
import { readMathImage } from "@/lib/math-image-store";

// 그림 변형의 정답 확인: 브라우저가 새 그림을 PNG로 바꿔 보내면, 그림과 함께 AI가 따로 풀어 보고 판정한다.
// body: { variants: RawVariant[], images: (string | null)[] }  images[i]는 "data:image/png;base64,…"
export const maxDuration = 300;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "AI 키(ANTHROPIC_API_KEY)가 설정되지 않았어요." }, { status: 503 });
  const { id } = await params;
  const p = await prisma.mathProblem.findUnique({ where: { id }, select: { figureImageId: true } });
  if (!p) return NextResponse.json({ error: "문제를 찾을 수 없습니다" }, { status: 404 });
  // 원본 그림도 함께 보여 줘 새 그림이 같은 모양인지 검사한다(못 읽으면 검사 없이 풀기만)
  const img = p.figureImageId ? await readMathImage(p.figureImageId).catch(() => null) : null;
  const original: VariantImage | null =
    img && ["image/png", "image/jpeg", "image/webp"].includes(img.mime) ? { base64: Buffer.from(img.bytes).toString("base64"), mediaType: img.mime as VariantImage["mediaType"] } : null;
  const body = await request.json().catch(() => ({}));
  const list = Array.isArray(body?.variants) ? (body.variants as unknown[]).slice(0, 5) : [];
  const variants = list.map(rawVariantFrom);
  if (!variants.length || variants.some((v) => !v)) return NextResponse.json({ error: "확인할 변형 문제를 읽지 못했어요." }, { status: 400 });
  const images = Array.isArray(body?.images) ? (body.images as unknown[]) : [];
  try {
    const drafts = await verifyFigureVariants(variants as RawVariant[], variants.map((_, i) => pngFromDataUrl(images[i])), variantAi, original);
    return NextResponse.json({ drafts });
  } catch (e) {
    console.error("그림 변형 정답 확인 실패:", e);
    return NextResponse.json({ error: "정답 확인을 하지 못했어요." }, { status: 502 });
  }
}
