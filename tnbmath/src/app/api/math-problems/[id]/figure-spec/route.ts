import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { originAi } from "@/lib/claude";
import { checkOriginSpec, figureFromSpec, makeOriginSpec, readStoredSpec, storedSpecText, type OriginImage } from "@/lib/figure-origin";
import { pngFromDataUrl } from "@/lib/math-variant";
import { readMathImage } from "@/lib/math-image-store";

// 원본 그림 설계도(AI 변형 그림의 바탕). src/lib/figure-origin.ts
// body {}            → 저장된 설계도가 있으면 그대로({cached:true}), 없으면 AI가 새로 만든다(아직 저장 안 함)
// body {refresh:true} → 저장된 것을 무시하고 새로 만든다
// body {spec, png}   → 브라우저가 그린 PNG를 원본과 비교해 필요하면 한 번 고치고, 문제에 저장한다
export const maxDuration = 300;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const p = await prisma.mathProblem.findUnique({ where: { id }, select: { problemLatex: true, figureImageId: true, figureSpec: true } });
  if (!p) return NextResponse.json({ error: "문제를 찾을 수 없습니다" }, { status: 404 });
  if (!p.figureImageId) return NextResponse.json({ error: "그림이 없는 문제예요." }, { status: 400 });
  const body = await request.json().catch(() => ({}));

  const stored = readStoredSpec(p.figureSpec, p.figureImageId);
  if (stored && !body?.refresh && body?.spec == null)
    return NextResponse.json({ cached: true, spec: stored.spec, svg: stored.svg, checked: stored.checked, note: stored.note ?? null });

  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "AI 키(ANTHROPIC_API_KEY)가 설정되지 않았어요." }, { status: 503 });
  const img = await readMathImage(p.figureImageId).catch(() => null);
  if (img?.mime === "image/svg+xml")
    return NextResponse.json({ error: "AI 변형으로 만든 그림이 붙은 문제예요. 원본 문제에서 변형을 만들어 주세요." }, { status: 400 });
  if (!img || !["image/png", "image/jpeg", "image/webp"].includes(img.mime))
    return NextResponse.json({ error: "원본 그림을 읽지 못했어요. 그림을 다시 넣어 주세요." }, { status: 400 });
  const original: OriginImage = { base64: Buffer.from(img.bytes).toString("base64"), mediaType: img.mime as OriginImage["mediaType"] };

  try {
    if (body?.spec == null) {
      const made = await makeOriginSpec(p.problemLatex, original, originAi);
      return NextResponse.json({ cached: false, spec: made.spec, svg: made.svg, checked: "unchecked", note: null });
    }
    if ("error" in figureFromSpec(body.spec)) return NextResponse.json({ error: "설계도를 읽지 못했어요." }, { status: 400 });
    const png = pngFromDataUrl(body.png);
    if (!png) return NextResponse.json({ error: "그림(PNG)을 받지 못했어요." }, { status: 400 });
    const r = await checkOriginSpec(body.spec, original, png, originAi);
    await prisma.mathProblem.update({
      where: { id },
      data: { figureSpec: storedSpecText({ imageId: p.figureImageId, spec: r.spec, checked: r.checked, note: r.note }) },
    });
    return NextResponse.json({ cached: false, spec: r.spec, svg: r.svg, checked: r.checked, note: r.note ?? null });
  } catch (e) {
    console.error("원본 그림 설계도 실패:", e);
    const msg = e instanceof Error ? e.message : "원본 그림 설계도를 만들지 못했어요.";
    return NextResponse.json({ error: msg }, { status: /설계도|그림/.test(msg) ? 400 : 502 });
  }
}
