import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { gradeAndStorePlacement, itemMetas, loadPlacement } from "@/lib/placement-store";

// 종이로 본 입학테스트의 답 입력(선생님). body: { selected: string[] (문항 순서) }
// 다시 저장하면 이전 답을 지우고 새로 채점한다(태블릿 응시를 고쳐 넣을 때도 쓴다).
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const t = await loadPlacement(id);
  if (!t) return NextResponse.json({ error: "응시 기록이 없어요" }, { status: 404 });
  if (!t.consentAt) return NextResponse.json({ error: "응시자 정보와 동의가 아직 없어요" }, { status: 400 });
  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.selected)) return NextResponse.json({ error: "잘못된 요청입니다" }, { status: 400 });
  const items = itemMetas(t.worksheet.items);
  const prev = new Map(t.answers.map((a) => [a.worksheetItemId, a.timeSpentMs]));
  const answers = new Map(
    items.map((it, i) => [it.id, { selected: typeof body.selected[i] === "string" ? body.selected[i] : "", timeSpentMs: prev.get(it.id) ?? null }])
  );
  const g = await gradeAndStorePlacement(id, items, answers);
  return NextResponse.json({ score: g.score, totalPoints: g.totalPoints, correctCount: g.correctCount }, { status: 201 });
}
