import { NextRequest, NextResponse } from "next/server";
import { getStudentFromRequest } from "@/lib/student-auth";
import { loadStudentBook, submitBookPage } from "@/lib/textbook-server";

// 학생 앱: 교재 한 쪽의 답을 내고 바로 채점. body { answers: [{ itemId, selected }] }
// 이미 채점된 문항은 다시 채점하지 않는다(고치는 건 선생님). 빈 답은 안 낸 것으로 둔다.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; page: string }> }) {
  const student = await getStudentFromRequest(request);
  if (!student) return NextResponse.json({ error: "인증 필요" }, { status: 401 });
  const { id, page } = await params;
  const pageNo = Number(page);
  if (!Number.isInteger(pageNo) || pageNo < 0) return NextResponse.json({ error: "쪽 번호가 이상해요" }, { status: 400 });
  const assignment = await loadStudentBook(student.studentId, id);
  if (!assignment) return NextResponse.json({ error: "교재를 찾을 수 없어요" }, { status: 404 });
  const body = await request.json().catch(() => null);
  const answers = Array.isArray(body?.answers) ? body.answers : [];
  const r = await submitBookPage(assignment, student.studentId, pageNo, answers);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
