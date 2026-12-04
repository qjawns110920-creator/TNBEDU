import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff, isAdmin, canAccessClass } from "@/lib/api-auth";
import type { SessionPayload } from "@/lib/auth";
import { isValidPeriod, periodTag, type Period } from "@/lib/report-format";

// 리포트 "선생님 한마디"(학생·기간마다 하나)
// GET ?classId&kind&key → { comments: { [studentId]: body } }
// PUT { studentId, kind, key, body } → 저장(빈 글이면 지움)

async function canSeeStudent(staff: SessionPayload, studentId: string) {
  if (isAdmin(staff)) return true;
  return !!(await prisma.enrollment.findFirst({ where: { studentId, class: { teacherId: staff.sub } }, select: { id: true } }));
}

export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const sp = request.nextUrl.searchParams;
  const classId = sp.get("classId");
  const kind = sp.get("kind");
  const key = sp.get("key");
  if (!classId || !isValidPeriod(kind, key)) return NextResponse.json({ error: "반과 기간이 필요해요" }, { status: 400 });
  if (!(await canAccessClass(staff, classId))) return NextResponse.json({ error: "담당 반이 아닙니다" }, { status: 403 });

  const enr = await prisma.enrollment.findMany({ where: { classId, status: "active" }, select: { studentId: true } });
  const rows = await prisma.teacherComment.findMany({
    where: { studentId: { in: enr.map((e) => e.studentId) }, period: periodTag({ kind, key } as Period) },
    orderBy: { updatedAt: "desc" },
    select: { studentId: true, body: true },
  });
  const comments: Record<string, string> = {};
  for (const r of rows) if (!(r.studentId in comments)) comments[r.studentId] = r.body;
  return NextResponse.json({ comments });
}

export async function PUT(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const b = await request.json().catch(() => ({}));
  if (typeof b.studentId !== "string" || !isValidPeriod(b.kind, b.key)) return NextResponse.json({ error: "학생과 기간이 필요해요" }, { status: 400 });
  if (!(await canSeeStudent(staff, b.studentId))) return NextResponse.json({ error: "담당 학생이 아닙니다" }, { status: 403 });
  const text = typeof b.body === "string" ? b.body.trim().slice(0, 1000) : "";
  const period = periodTag({ kind: b.kind, key: b.key } as Period);

  const existing = await prisma.teacherComment.findMany({ where: { studentId: b.studentId, period }, select: { id: true } });
  if (!text) {
    await prisma.teacherComment.deleteMany({ where: { id: { in: existing.map((e) => e.id) } } });
    return NextResponse.json({ body: "" });
  }
  if (existing.length) {
    await prisma.teacherComment.update({ where: { id: existing[0].id }, data: { body: text, teacherId: staff.sub } });
    if (existing.length > 1) await prisma.teacherComment.deleteMany({ where: { id: { in: existing.slice(1).map((e) => e.id) } } });
  } else {
    await prisma.teacherComment.create({ data: { teacherId: staff.sub, studentId: b.studentId, scope: "report", period, body: text } });
  }
  return NextResponse.json({ body: text });
}
