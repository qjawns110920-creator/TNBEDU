import { NextRequest, NextResponse } from "next/server";
import { getStudentFromRequest } from "@/lib/student-auth";
import { bookAnswers, buildBookView, loadStudentBook } from "@/lib/textbook-server";

// 학생 앱 교재 한 권: 단원·쪽·문항 번호(문제 내용은 보내지 않는다 — 종이 교재로 푼다).
// 정답은 틀린 문항에만 보여 준다(아직 안 푼 문항의 정답은 보내지 않는다).
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const student = await getStudentFromRequest(request);
  if (!student) return NextResponse.json({ error: "인증 필요" }, { status: 401 });
  const { id } = await params;
  const assignment = await loadStudentBook(student.studentId, id);
  if (!assignment) return NextResponse.json({ error: "교재를 찾을 수 없어요" }, { status: 404 });
  const { answers } = await bookAnswers(id, student.studentId);
  const view = buildBookView(assignment, answers);
  return NextResponse.json({
    assignment: { id: assignment.id, title: assignment.title },
    progress: view.progress,
    sections: view.sections.map((s) => ({
      title: s.title,
      pages: s.pages.map((p) => ({
        page: p.page,
        progress: p.progress,
        items: p.items.map((it) => ({
          itemId: it.refId,
          label: it.label,
          choicesCount: it.choicesCount,
          multi: it.multi, // 정답 개수만(교재에도 "정답 2개"라고 적혀 있다)
          selected: it.selected,
          state: it.state,
          correct: it.state === "X" ? it.correct : null,
        })),
      })),
    })),
  });
}
