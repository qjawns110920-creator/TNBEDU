import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { loadRoster, sortedStudents } from "@/lib/staff-roster";

// 학생별 학습 화면 왼쪽 목록: 볼 수 있는 반과 학생(학년/반으로 묶는 건 화면이 한다)
export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const r = await loadRoster(staff);
  return NextResponse.json({ classes: r.classes, students: sortedStudents(r.students) });
}
