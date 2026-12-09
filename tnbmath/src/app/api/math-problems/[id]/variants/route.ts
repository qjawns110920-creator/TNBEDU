import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { variantAi } from "@/lib/claude";
import { findMathType } from "@/lib/math-types";
import { makeFigureVariants, makeVariantDrafts, type VariantImage } from "@/lib/math-variant";
import { readMathImage } from "@/lib/math-image-store";
import { readStoredSpec } from "@/lib/figure-origin";

// GET: 이 문제에서 만들어 저장한 변형 문제 목록
// POST: AI가 변형 문제 3개를 만들고 정답을 확인해 돌려준다(저장하지 않음 — 선생님이 고른 것만 /save로 저장)
//   그림 문제는 먼저 /figure-spec으로 원본 설계도를 만들어 둔다(없으면 예전처럼 처음부터 그린다).
//   그림 문제는 { pending, dropped }: 새 그림까지 만들어 돌려주고, 정답 확인은 브라우저가 그림을 PNG로 바꿔 /verify로.
// AI를 두 번(만들기 → 다시 풀기) 부르고, 형식이 깨지면 다시 묻기도 해서 넉넉히(Vercel 모든 요금제 최대 300초)
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const variants = await prisma.mathProblem.findMany({
    where: { variantOfId: id },
    orderBy: { createdAt: "asc" },
    select: { id: true, problemLatex: true, answer: true, solution: true, variantKind: true, variantCheck: true, figureImageId: true, createdAt: true },
  });
  return NextResponse.json({ variants });
}

export async function POST(_req: Request, { params }: Ctx) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "AI 키(ANTHROPIC_API_KEY)가 설정되지 않았어요." }, { status: 503 });
  const { id } = await params;
  const p = await prisma.mathProblem.findUnique({ where: { id } });
  if (!p) return NextResponse.json({ error: "문제를 찾을 수 없습니다" }, { status: 404 });
  const src = {
    problemLatex: p.problemLatex,
    answer: p.answer,
    solution: p.solution,
    unit: p.unit,
    difficulty: p.difficulty,
    typeName: p.typeCode ? (findMathType(p.typeCode)?.type.name ?? null) : null,
    figureImageId: p.figureImageId,
    // 원본 그림 설계도(/figure-spec에서 만들어 저장). 있으면 변형은 이것을 복사해 숫자만 고친다
    figureSpec: readStoredSpec(p.figureSpec, p.figureImageId)?.spec ?? null,
  };
  try {
    if (p.figureImageId) {
      // AI에게는 잘라 둔 원본 그림을 보여 준다(새로 그린 SVG는 AI가 읽지 못함)
      const img = await readMathImage(p.figureImageId);
      if (img?.mime === "image/svg+xml")
        return NextResponse.json({ error: "AI 변형으로 만든 그림이 붙은 문제예요. 원본 문제에서 변형을 만들어 주세요." }, { status: 400 });
      if (!img || !["image/png", "image/jpeg", "image/webp"].includes(img.mime))
        return NextResponse.json({ error: "원본 그림을 읽지 못했어요. 그림을 다시 넣어 주세요." }, { status: 400 });
      const image: VariantImage = { base64: Buffer.from(img.bytes).toString("base64"), mediaType: img.mime as VariantImage["mediaType"] };
      const { pending, dropped } = await makeFigureVariants(src, variantAi, image);
      return NextResponse.json({ pending, dropped });
    }
    const drafts = await makeVariantDrafts(src, variantAi);
    return NextResponse.json({ drafts });
  } catch (e) {
    console.error("AI 변형 만들기 실패:", e);
    const msg = e instanceof Error ? e.message : "변형 문제를 만들지 못했어요.";
    return NextResponse.json({ error: msg }, { status: /그림|비어/.test(msg) ? 400 : 502 });
  }
}
