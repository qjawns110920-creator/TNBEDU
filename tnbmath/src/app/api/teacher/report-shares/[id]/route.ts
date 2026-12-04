import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { allowedStudentIds } from "@/lib/report-share";

// 링크 끄기: 그 주소로는 더 이상 열리지 않는다(되살리지 않고, 필요하면 새 링크를 만든다)
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const share = await prisma.reportShare.findUnique({ where: { id }, select: { studentId: true, revokedAt: true } });
  if (!share) return NextResponse.json({ error: "링크를 찾지 못했어요" }, { status: 404 });
  if (!(await allowedStudentIds(staff, [share.studentId])).size) return NextResponse.json({ error: "담당 학생이 아닙니다" }, { status: 403 });
  if (!share.revokedAt) await prisma.reportShare.update({ where: { id }, data: { revokedAt: new Date() } });
  return NextResponse.json({ ok: true });
}
