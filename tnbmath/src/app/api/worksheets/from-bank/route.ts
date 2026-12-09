import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { isCategory } from "@/lib/worksheet-summary";
import { createBankWorksheet } from "@/lib/worksheet-create";

// 수학 문제은행에서 고른 문제로 학습지(Worksheet) 만들기.
// body: { title, grade?, category?, items: [{ mathProblemId, answer }] } — 순서대로 1번부터.
// 배점은 서버가 정한다: 100점을 문제 수로 나누고 남는 점수는 어려운 문제부터(worksheetPoints). 보낸 points는 쓰지 않는다.
// 만든 학습지는 기존 반·개인 배정과 자동 채점(정답키)을 그대로 쓴다.
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as {
    title?: string;
    grade?: string;
    category?: string;
    items?: { mathProblemId?: string; answer?: string; points?: number }[];
  } | null;
  const title = body?.title?.trim();
  const items = Array.isArray(body?.items) ? body!.items : [];
  if (!title || items.length === 0) {
    return NextResponse.json({ error: "제목과 문제가 필요합니다" }, { status: 400 });
  }
  if (items.length > 200) return NextResponse.json({ error: "한 학습지는 200문제까지예요" }, { status: 400 });
  if (items.some((it) => !it.mathProblemId || !String(it.answer ?? "").trim())) {
    return NextResponse.json({ error: "모든 문제에 정답이 있어야 해요(채점에 필요)" }, { status: 400 });
  }

  const r = await createBankWorksheet({
    title,
    grade: body?.grade?.trim() || null,
    category: isCategory(body?.category) ? body!.category : null,
    createdById: staff.sub,
    items: items.map((it) => ({ mathProblemId: it.mathProblemId!, answer: String(it.answer) })),
  });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const { worksheet } = r;

  return NextResponse.json({ worksheet }, { status: 201 });
}
