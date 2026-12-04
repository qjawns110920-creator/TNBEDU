import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff, isAdmin, canAccessClass } from "@/lib/api-auth";
import { isValidPeriod, loadStudentReports, type Period } from "@/lib/student-report";

export const maxDuration = 60;

// 학부모 리포트 자료. ?kind=week&key=2026-11-30 (또는 kind=month&key=2026-12, 예전 방식 month=2026-12) & (studentId=… | classId=…)
export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });

  const sp = request.nextUrl.searchParams;
  const kind = sp.get("kind") ?? "month";
  const key = sp.get("key") ?? sp.get("month");
  if (!isValidPeriod(kind, key)) return NextResponse.json({ error: "기간이 올바르지 않아요(주간은 월요일 날짜, 월간은 2026-12 형식)" }, { status: 400 });
  const period = { kind, key } as Period;

  let ids: string[] = [];
  const studentId = sp.get("studentId");
  const classId = sp.get("classId");
  if (studentId) {
    // 담당자는 본인 담당반 학생만
    if (!isAdmin(staff)) {
      const owned = await prisma.enrollment.findFirst({
        where: { studentId, class: { teacherId: staff.sub } },
        select: { id: true },
      });
      if (!owned) return NextResponse.json({ error: "담당 학생이 아닙니다" }, { status: 403 });
    }
    ids = [studentId];
  } else if (classId) {
    if (!(await canAccessClass(staff, classId))) {
      return NextResponse.json({ error: "담당 반이 아닙니다" }, { status: 403 });
    }
    const enr = await prisma.enrollment.findMany({
      where: { classId, status: "active" },
      include: { student: { select: { id: true, name: true } } },
    });
    ids = enr.sort((a, b) => a.student.name.localeCompare(b.student.name, "ko")).map((e) => e.student.id);
  } else {
    return NextResponse.json({ error: "studentId 또는 classId가 필요합니다" }, { status: 400 });
  }

  const reports = await loadStudentReports(ids, period);
  return NextResponse.json({ period, reports });
}
