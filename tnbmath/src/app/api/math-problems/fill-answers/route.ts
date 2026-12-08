import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { matchPrinted, parsePrintedAnswers } from "@/lib/math-answer-fill";

// 정답지(정답·해설 쪽)를 따로 올렸을 때: 같은 출처의 문제은행 문제 중 정답이 빈 것에 번호를 맞춰 넣는다.
// body: { source: 출처(업로드 때 적은 것과 같아야 함), answers: [{number, answer, solution?}] }
// 정답: 빈 문제와 AI 풀이 정답(인쇄된 정답이 더 믿을 만함)만 바꾼다. 정답지·선생님 정답은 그대로.
// 해설: 인쇄된 해설이 있으면 해설이 빈 문제와 AI 풀이 문제에 넣는다(이미 정답이 있는 문제도 해설만 채움).
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const source = typeof body?.source === "string" ? body.source.trim() : "";
  const answers = parsePrintedAnswers(body?.answers);
  if (!source) return NextResponse.json({ error: "출처를 적어야 정답을 맞출 수 있어요." }, { status: 400 });
  if (!answers.length) return NextResponse.json({ filled: 0, matched: 0 });

  const rows = await prisma.mathProblem.findMany({
    where: { source, number: { in: answers.map((a) => a.number) } },
    select: { id: true, number: true, problemLatex: true, answer: true, answerSource: true, solution: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const m = matchPrinted(rows.map((r) => ({ ...r, key: r.id })), answers);
  let filled = 0;
  let solutions = 0;
  for (const [id, hit] of m) {
    const row = byId.get(id)!;
    const ai = row.answerSource === "AI풀이";
    const takeAnswer = !!hit.answer && (!row.answer || ai);
    const takeSolution = !!hit.solution && (!row.solution?.trim() || ai);
    if (!takeAnswer && !takeSolution) continue;
    await prisma.mathProblem.update({
      where: { id },
      data: {
        ...(takeAnswer ? { answer: hit.answer, answerSource: "정답지" } : {}),
        ...(takeSolution ? { solution: hit.solution } : {}),
      },
    });
    if (takeAnswer) filled++;
    if (takeSolution) solutions++;
  }
  return NextResponse.json({ filled, solutions, matched: m.size });
}
