import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getStudentFromRequest } from "@/lib/student-auth";
import { stripFigurePlaceholder } from "@/lib/math-worksheet";
import { hiddenFromStudents } from "@/lib/content-policy";

// 학생 오답노트 목록 (기본: 미완료만, ?all=1 이면 전체)
export async function GET(request: NextRequest) {
  const student = await getStudentFromRequest(request);
  if (!student) return NextResponse.json({ error: "인증 필요" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const includeResolved = searchParams.get("all") === "1";

  const notes = await prisma.wrongNote.findMany({
    where: {
      studentId: student.studentId,
      ...(includeResolved ? {} : { resolved: false }),
    },
    include: { answer: true },
    orderBy: { createdAt: "desc" },
  });

  // 답안은 학습지 문항(WorksheetItem)을 가리킨다. 문제은행에서 만든 학습지면 원본 문제(MathProblem)도 붙인다.
  const itemIds = [...new Set(notes.filter((n) => n.answer.refType === "worksheet_item").map((n) => n.answer.refId))];
  const items = itemIds.length
    ? await prisma.worksheetItem.findMany({
        where: { id: { in: itemIds } },
        select: { id: true, number: true, answer: true, mathProblemId: true, worksheet: { select: { title: true } } },
      })
    : [];
  const problemIds = items.map((it) => it.mathProblemId).filter((x): x is string => !!x);
  const problems = problemIds.length
    ? await prisma.mathProblem.findMany({
        where: { id: { in: problemIds } },
        select: { id: true, problemLatex: true, figureImageId: true, solution: true, sourceType: true },
      })
    : [];
  const itemMap = new Map(items.map((it) => [it.id, it]));
  const problemMap = new Map(problems.map((p) => [p.id, p]));

  const result = notes.map((n) => {
    const it = itemMap.get(n.answer.refId);
    const found = it?.mathProblemId ? problemMap.get(it.mathProblemId) : undefined;
    // 교재 문제는 본문·풀이를 보내지 않고 "학습지 이름 n번"으로만 보여 준다
    const p = found && !hiddenFromStudents(found.sourceType) ? found : undefined;
    // 문제 본문이 없는 학습지(외부 문제지 파일)는 "학습지 이름 n번"으로 보여 준다
    const text = p
      ? p.figureImageId
        ? stripFigurePlaceholder(p.problemLatex)
        : p.problemLatex
      : it
        ? `${it.worksheet.title} ${it.number}번`
        : "";
    return {
      id: n.id,
      note: n.note,
      resolved: n.resolved,
      createdAt: n.createdAt,
      selected: n.answer.selected,
      canPractice: false,
      itemId: n.answer.refType === "worksheet_item" ? n.answer.refId : null, // 해설강의 ▶를 찾을 때 쓴다
      question: it
        ? {
            question: text,
            passage: "",
            choices: [],
            correct: it.answer,
            explanation: p?.solution ?? null,
            questionType: "math",
          }
        : null,
    };
  });

  return NextResponse.json({ notes: result });
}
