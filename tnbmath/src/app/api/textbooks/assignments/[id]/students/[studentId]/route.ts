import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { bookAnswers, buildBookView, cancelBook, cancelBookPreview, loadStaffBook } from "@/lib/textbook-server";

// 선생님 교재 탭: 단원·쪽·문항(정답·학생 답·O/X). DELETE는 교재 주기 취소. 채점은 /api/assignments/[id]/students/[studentId]/marks(PUT)로 한다.
// ?item=문항id 를 붙이면 그 문항의 문제·해설만 돌려준다(해설 버튼).
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; studentId: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id, studentId } = await params;
  const r = await loadStaffBook(staff, id, studentId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { assignment } = r;

  // ?cancel=1: 교재 주기 취소 전에 지워질 개수(확인 창용)
  if (new URL(request.url).searchParams.get("cancel")) {
    return NextResponse.json(await cancelBookPreview(id, studentId));
  }

  const itemId = new URL(request.url).searchParams.get("item");
  if (itemId) {
    const it = assignment.assessment.worksheet?.items.find((x) => x.id === itemId);
    if (!it?.mathProblemId) return NextResponse.json({ problem: null });
    const problem = await prisma.mathProblem.findUnique({
      where: { id: it.mathProblemId },
      select: { id: true, problemLatex: true, solution: true, typeCode: true, unit: true, difficulty: true, source: true, figureImageId: true, figureRedrawImageId: true, useFigureRedraw: true },
    });
    return NextResponse.json({ problem });
  }

  const { answers } = await bookAnswers(id, studentId);
  const student = await prisma.studentProfile.findUnique({ where: { id: studentId }, select: { id: true, name: true } });
  return NextResponse.json({ assignment: { id: assignment.id, title: assignment.title }, student, ...buildBookView(assignment, answers) });
}

// 교재 주기 취소: 그 학생의 이 교재 채점 기록·낸 답·오답노트까지 지운다(되돌릴 수 없음)
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string; studentId: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id, studentId } = await params;
  const r = await cancelBook(staff, id, studentId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
