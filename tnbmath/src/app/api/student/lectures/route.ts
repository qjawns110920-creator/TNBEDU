import { NextRequest, NextResponse } from "next/server";
import { getStudentFromRequest } from "@/lib/student-auth";
import { studentLectures } from "@/lib/lecture-video-server";

// 학생 앱: GET ?items=학습지문항id,... → { lectures: { 문항id: { title, provider, url } } }
// 그 학생이 답을 낸(제출·채점된) 문항 중 해설강의가 붙은 것만 온다
export async function GET(req: NextRequest) {
  const student = await getStudentFromRequest(req);
  if (!student) return NextResponse.json({ error: "인증 필요" }, { status: 401 });
  const items = (req.nextUrl.searchParams.get("items") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return NextResponse.json({ lectures: await studentLectures(student.studentId, items) });
}
