import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { solveForAnswers } from "@/lib/claude";
import { buildSolvePrompt, parseSolved, parseSolvedSolutions } from "@/lib/math-variant";
import { agreedAnswer, canAiSolve } from "@/lib/math-answer-fill";

export const maxDuration = 300;

const PER_REQUEST = 5; // 한 번 부를 때 푸는 문제 수(두 번씩 따로 풀어서 비교)

// 정답이 빈 문제를 AI가 두 번 따로 풀어, 답이 같을 때만 저장한다(answerSource "AI풀이" → 화면에 '확인 권장').
// 그림이 있는 문제는 AI가 그림을 못 보므로 풀지 않는다.
// body: { ids?: 이 문제들만, skipIds?: 이미 시도한 문제 }
// 답: { filled, answers: {id: 정답}, failedIds(두 답이 다르거나 못 풂), figureIds(그림 문제라 건너뜀), left }
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "AI 키(ANTHROPIC_API_KEY)가 설정되지 않았어요." }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 2000) : []);
  const ids = strs(body?.ids);
  const skip = new Set(strs(body?.skipIds));

  const blank = await prisma.mathProblem.findMany({
    where: { OR: [{ answer: null }, { answer: "" }], ...(ids.length ? { id: { in: ids } } : {}) },
    select: { id: true, problemLatex: true, figureImageId: true, solution: true },
    orderBy: { createdAt: "asc" },
    take: 5000,
  });
  const figureIds = blank.filter((p) => !skip.has(p.id) && !canAiSolve(p)).map((p) => p.id);
  const todo = blank.filter((p) => !skip.has(p.id) && canAiSolve(p));
  const batch = todo.slice(0, PER_REQUEST);

  let filled = 0;
  const failedIds: string[] = [];
  const answers: Record<string, string> = {}; // 채운 문제 id → 정답(화면이 바로 반영)
  if (batch.length) {
    const prompt = buildSolvePrompt(batch.map((p) => p.problemLatex));
    let first: (string | null)[] = [];
    let second: (string | null)[] = [];
    let sols: (string | null)[] = [];
    try {
      const [a, b] = await Promise.all([solveForAnswers(prompt), solveForAnswers(prompt)]);
      first = parseSolved(a, batch.length);
      second = parseSolved(b, batch.length);
      // 해설은 두 풀이 중 먼저 온 것(답이 같을 때만 쓰므로 어느 쪽이든 같은 결론), 없으면 다른 쪽
      const sa = parseSolvedSolutions(a, batch.length);
      const sb = parseSolvedSolutions(b, batch.length);
      sols = sa.map((x, i) => x ?? sb[i]);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "AI가 풀지 못했어요." }, { status: 502 });
    }
    for (let i = 0; i < batch.length; i++) {
      const p = batch[i];
      const ans = agreedAnswer(first[i], second[i], p.problemLatex);
      if (!ans) {
        failedIds.push(p.id);
        continue;
      }
      const r = await prisma.mathProblem.updateMany({
        where: { id: p.id, OR: [{ answer: null }, { answer: "" }] },
        // 해설이 빈 문제에만 AI 해설을 넣는다(인쇄된 해설이 있으면 그대로)
        data: { answer: ans, answerSource: "AI풀이", ...(sols[i] && !p.solution?.trim() ? { solution: sols[i] } : {}) },
      });
      filled += r.count;
      if (r.count) answers[p.id] = ans;
    }
  }
  return NextResponse.json({ filled, answers, failedIds, figureIds, left: Math.max(0, todo.length - batch.length) });
}
