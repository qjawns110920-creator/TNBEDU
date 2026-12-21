import { effectiveFigureId } from "@/lib/figure-svg";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getStudentFromRequest } from "@/lib/student-auth";
import { stripFigurePlaceholder } from "@/lib/math-worksheet";
import { studentImageUrls } from "@/lib/math-image-store";
import { hiddenFromStudents } from "@/lib/content-policy";

// 학생이 풀 문항을 내려준다 (정답 제거). [id] = assignmentId
// 학습지: 문제지 파일 + 문항 메타(정답키 제외)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const student = await getStudentFromRequest(request);
  if (!student) return NextResponse.json({ error: "인증 필요" }, { status: 401 });

  const { id } = await params;
  const assignment = await prisma.assignment.findUnique({
    where: { id },
    include: {
      assessment: {
        include: {
          worksheet: { include: { items: { orderBy: { number: "asc" } } } },
        },
      },
    },
  });
  if (!assignment || assignment.isBook) {
    return NextResponse.json({ error: "과제를 찾을 수 없습니다" }, { status: 404 });
  }

  const enrolled = await prisma.enrollment.findFirst({
    where: {
      studentId: student.studentId,
      classId: assignment.classId,
      status: "active",
    },
  });
  if (!enrolled) {
    return NextResponse.json({ error: "이 과제에 접근할 수 없습니다" }, { status: 403 });
  }
  // 지정 학생 과제면 대상자만 접근
  if (assignment.studentIds) {
    try {
      const ids = JSON.parse(assignment.studentIds) as string[];
      if (Array.isArray(ids) && ids.length > 0 && !ids.includes(student.studentId)) {
        return NextResponse.json({ error: "배정 대상이 아닙니다" }, { status: 403 });
      }
    } catch {
      /* ignore */
    }
  }

  const type = assignment.assessment.type;
  const base = {
    assignment: { id: assignment.id, title: assignment.title, dueAt: assignment.dueAt },
    type,
    // 제한 시간(분). 학습지에는 아직 없어 null(학생 앱은 null이면 타이머를 숨긴다)
    timeLimit: null,
  };

  {
    const ws = assignment.assessment.worksheet;
    // 문제은행으로 만든 학습지: 문제 본문(LaTeX)과 그림을 함께 보낸다(파일이 없으므로).
    // 학생 앱은 헤더 토큰으로 인증해 <img>로 보호된 그림을 직접 못 받으므로, 그림은 임시 주소나 data URL로 싣는다.
    const problemIds = (ws?.items ?? []).map((it) => it.mathProblemId).filter((x): x is string => !!x);
    // 그림은 "새 그림 쓰기"가 켜져 있으면 AI가 새로 그린 그림, 아니면 원본
    const problems = (
      problemIds.length
        ? await prisma.mathProblem.findMany({
            where: { id: { in: problemIds } },
            select: { id: true, problemLatex: true, figureImageId: true, figureRedrawImageId: true, useFigureRedraw: true, sourceType: true },
          })
        : []
    ).map((p) => ({ ...p, figureImageId: effectiveFigureId(p) }));
    // 교재 문제는 본문·그림을 보내지 않는다(종이로 풀고 답만 입력)
    const figureIds = problems
      .filter((p) => !hiddenFromStudents(p.sourceType))
      .map((p) => p.figureImageId)
      .filter((x): x is string => !!x);
    // R2 그림은 1시간짜리 임시 주소, 로컬 DB 그림은 data URL(응답 크기 제한 안에서)
    const figureUrl = await studentImageUrls(figureIds);
    const byId = new Map(problems.map((p) => [p.id, p]));
    const items = (ws?.items ?? []).map((it) => {
      const found = it.mathProblemId ? byId.get(it.mathProblemId) : undefined;
      const paperOnly = !!found && hiddenFromStudents(found.sourceType);
      const p = paperOnly ? undefined : found;
      const figure = p?.figureImageId ? figureUrl.get(p.figureImageId) ?? null : null;
      return {
        itemId: it.id,
        number: it.number,
        points: it.points,
        choicesCount: it.choicesCount,
        problemLatex: p ? (p.figureImageId ? stripFigurePlaceholder(p.problemLatex) : p.problemLatex) : null,
        figure,
        paperOnly,
      };
    });
    return NextResponse.json({
      ...base,
      fileUrl: ws?.fileUrl ?? null,
      worksheetTitle: ws?.title ?? "",
      items,
    });
  }

}
