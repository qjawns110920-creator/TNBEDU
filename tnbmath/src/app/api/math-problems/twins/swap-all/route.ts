import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { swapAllToTwins } from "@/lib/math-twin";
import { fullProblems, readCandidates, TWIN_SELECT } from "@/lib/twin-candidates";

// 학습지 전체를 쌍둥이로: POST { ids: [담은 문제 id, 순서대로] }
// → { problems: [바꿀 문제 또는 null(쌍둥이 없음)], missing: [쌍둥이 없는 자리(0부터)] }
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const ids: string[] = Array.isArray(body?.ids) ? body.ids.filter((x: unknown): x is string => typeof x === "string").slice(0, 200) : [];
  if (!ids.length) return NextResponse.json({ error: "바꿀 문제가 없어요" }, { status: 400 });
  const rows = await prisma.mathProblem.findMany({ where: { id: { in: ids } }, select: TWIN_SELECT });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const targets = ids.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => !!r);
  if (targets.length !== ids.length) return NextResponse.json({ error: "지워진 문제가 있어요. 화면을 새로 고쳐 주세요." }, { status: 409 });
  const candidates = await readCandidates(targets);
  const { picks, missing } = swapAllToTwins(targets, candidates);
  const full = await fullProblems(picks.filter((p): p is NonNullable<typeof p> => !!p).map((p) => p.id));
  const fullById = new Map(full.map((p) => [p.id, p]));
  return NextResponse.json({ problems: picks.map((p) => (p ? fullById.get(p.id) ?? null : null)), missing });
}
