import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { variantRecord } from "@/lib/math-variant";
import { svgToStoredImage } from "@/lib/figure-svg";
import { assertImageStorage, deleteMathImages, storeMathImage, STORAGE_UNAVAILABLE_MESSAGE } from "@/lib/math-image-store";

// 선생님이 확인한 변형 문제 하나를 문제은행에 저장한다(원본과 연결).
// body: { kind, check, edited, confirmed, problemLatex, answer, solution, figure? }
// 그림 문제는 화면이 보낸 그림 파일이 아니라 설계도(figure)를 받아 서버가 다시 그려 저장한다.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const original = await prisma.mathProblem.findUnique({
    where: { id },
    select: { id: true, source: true, sourceType: true, grade: true, unit: true, difficulty: true, typeCode: true, figureImageId: true },
  });
  if (!original) return NextResponse.json({ error: "원본 문제를 찾을 수 없습니다" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const r = variantRecord(original, body ?? {});
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  // 그림 문제는 숫자가 그림에만 있어 글이 같을 수 있다(그림이 다르면 다른 문제·쌍둥이)
  if (!r.figureSvg) {
    const dup = await prisma.mathProblem.findFirst({ where: { dupKey: r.data.dupKey }, select: { id: true } });
    if (dup) return NextResponse.json({ error: "똑같은 문제가 이미 문제은행에 있어요." }, { status: 409 });
  }
  let figureImageId: string | null = null;
  if (r.figureSvg) {
    const stored = svgToStoredImage(r.figureSvg);
    if (!stored) return NextResponse.json({ error: "새 그림을 저장할 수 없어요. 변형을 다시 만들어 주세요." }, { status: 400 });
    try {
      assertImageStorage();
      figureImageId = await storeMathImage(stored);
    } catch (e) {
      const msg = (e as Error).message;
      return NextResponse.json({ error: msg }, { status: msg === STORAGE_UNAVAILABLE_MESSAGE ? 503 : 500 });
    }
  }
  let problem;
  try {
    problem = await prisma.mathProblem.create({ data: { ...r.data, figureImageId } });
  } catch (e) {
    if (figureImageId) await deleteMathImages([figureImageId]); // 문제를 못 만들었으면 그림도 남기지 않는다
    throw e;
  }
  return NextResponse.json({ problem });
}
