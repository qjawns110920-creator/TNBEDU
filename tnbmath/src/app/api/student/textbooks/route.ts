import { NextRequest, NextResponse } from "next/server";
import { getStudentFromRequest } from "@/lib/student-auth";
import { studentBooks } from "@/lib/textbook-server";

// 학생 앱 교재 목록 + 진도
export async function GET(request: NextRequest) {
  const student = await getStudentFromRequest(request);
  if (!student) return NextResponse.json({ error: "인증 필요" }, { status: 401 });
  const books = await studentBooks(student.studentId);
  return NextResponse.json({ books: books.map(({ assignmentId, title, total, marked, wrong, review, complete }) => ({ assignmentId, title, total, marked, wrong, review, complete })) });
}
