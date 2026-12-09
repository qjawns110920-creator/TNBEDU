import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { twinPanel } from "@/lib/math-twin";
import { fullProblems, readCandidates, TWIN_SELECT } from "@/lib/twin-candidates";

// 담은 문제 하나의 쌍둥이·유사 목록. GET ?id=&exclude=a,b&difficulty=중&limit=10
export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const sp = new URL(request.url).searchParams;
  const id = sp.get("id");
  if (!id) return NextResponse.json({ error: "문제 id가 필요해요" }, { status: 400 });
  const exclude = (sp.get("exclude") ?? "").split(",").filter(Boolean);
  const difficulty = sp.get("difficulty") || null;
  const limit = Math.min(50, Math.max(1, Number(sp.get("limit")) || 10));

  const target = await prisma.mathProblem.findUnique({ where: { id }, select: TWIN_SELECT });
  if (!target) return NextResponse.json({ error: "문제를 찾을 수 없어요" }, { status: 404 });
  const candidates = await readCandidates([target]);
  const panel = twinPanel(target, candidates, { excludeIds: exclude, difficulty, similarLimit: limit });
  const [twins, similar] = await Promise.all([fullProblems(panel.twins.map((p) => p.id)), fullProblems(panel.similar.map((p) => p.id))]);
  const reason =
    !target.unit && !target.typeCode && !target.variantOfId && !twins.length
      ? "단원이나 유형이 없는 문제라 유사 문제를 찾기 어려워요. 문제를 고쳐 단원·유형을 넣어 주세요."
      : undefined;
  return NextResponse.json({ twins, similar, moreSimilar: panel.moreSimilar, reason });
}
