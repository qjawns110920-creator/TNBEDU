// 문제은행 문제로 학습지(Worksheet) 만들기 — 서버 전용 공통 부분(학습지 만들기 화면·오답 클리닉).
// 배점은 항상 100점을 나눈다(worksheetPoints). 정답은 선지 번호로 맞춰 저장한다.
import { prisma } from "@/lib/db";
import { detectChoicesCount, normalizeAnswer } from "@/lib/math-worksheet";
import { worksheetPoints } from "@/lib/worksheet-compose";
import type { WorksheetCategory } from "@/lib/worksheet-summary";

export interface BankWorksheetInput {
  title: string;
  grade: string | null;
  category: WorksheetCategory | null;
  createdById: string;
  items: { mathProblemId: string; answer: string; clinicOf?: string | null }[];
}

// 없는 문제가 있으면 { error }. 순서대로 1번부터.
export async function createBankWorksheet(input: BankWorksheetInput): Promise<{ worksheet: { id: string; title: string } } | { error: string }> {
  const ids = input.items.map((it) => it.mathProblemId);
  const problems = await prisma.mathProblem.findMany({
    where: { id: { in: ids } },
    select: { id: true, problemLatex: true, source: true, difficulty: true },
  });
  const byId = new Map(problems.map((p) => [p.id, p]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length > 0) return { error: `없는 문제가 ${missing.length}개 있어요(삭제됐을 수 있음)` };

  const points = worksheetPoints(ids.map((id) => byId.get(id)!.difficulty));
  const sources = [...new Set(problems.map((p) => p.source).filter(Boolean))];
  const worksheet = await prisma.worksheet.create({
    data: {
      subject: "math",
      title: input.title,
      grade: input.grade,
      category: input.category,
      createdById: input.createdById,
      source: sources.length === 1 ? sources[0] : sources.length > 1 ? "문제은행(여러 출처)" : "문제은행",
      itemCount: input.items.length,
      items: {
        create: input.items.map((it, i) => {
          const latex = byId.get(it.mathProblemId)!.problemLatex;
          const choicesCount = detectChoicesCount(latex);
          return {
            number: i + 1,
            // 선생님이 확인·입력한 값: 1~5는 선지 번호로(값 3이 ⑤ 선지 내용이어도 ③)
            answer: normalizeAnswer(String(it.answer), choicesCount),
            points: points[i],
            choicesCount,
            mathProblemId: it.mathProblemId,
            clinicOf: it.clinicOf ?? null,
          };
        }),
      },
    },
    select: { id: true, title: true },
  });
  return { worksheet };
}
