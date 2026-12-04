import { NextRequest, NextResponse } from "next/server";
import { gradeAndStorePlacement, itemMetas, loadPlacement } from "@/lib/placement-store";
import { loadByCode, NOT_FOUND } from "@/lib/placement-take";

// 답 제출 → 채점·저장하고 코드를 못 쓰게 한다. body: { answers: { [worksheetItemId]: { selected, timeSpentMs } } }
// 응시자 화면에는 점수를 보여 주지 않는다(결과는 선생님이 상담 때 보여 줌, 문제 유출 방지).
export async function POST(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await loadByCode(code);
  if (!t) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  if (!t.consentAt) return NextResponse.json({ error: "먼저 이름을 적고 동의해 주세요" }, { status: 400 });
  const body = await request.json().catch(() => null);
  const raw = body?.answers && typeof body.answers === "object" ? (body.answers as Record<string, unknown>) : {};
  const full = await loadPlacement(t.id);
  if (!full) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  const items = itemMetas(full.worksheet.items);
  const answers = new Map<string, { selected: string; timeSpentMs: number | null }>();
  for (const it of items) {
    const a = raw[it.id] as { selected?: unknown; timeSpentMs?: unknown } | undefined;
    answers.set(it.id, {
      selected: typeof a?.selected === "string" ? a.selected : "",
      timeSpentMs: typeof a?.timeSpentMs === "number" ? a.timeSpentMs : null,
    });
  }
  await gradeAndStorePlacement(t.id, items, answers);
  return NextResponse.json({ ok: true });
}
