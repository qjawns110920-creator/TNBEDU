import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { canAccessClass, requireStaff } from "@/lib/api-auth";

// "학생으로 등록": 입학테스트 응시 기록을 학생과 이어 붙인다.
// body: { mode: "new", username, classId? }  → 학생 계정을 새로 만든다(임시 비밀번호 6자리를 한 번만 돌려줌)
//       { mode: "link", studentId }           → 이미 가입한 학생과 연결한다
// 등록한 응시자의 이름·연락처는 보관 기간이 지나도 지우지 않는다(학생 기록이 되므로).
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const t = await prisma.placementTest.findUnique({
    where: { id },
    select: { studentId: true, name: true, grade: true, parentPhone: true, piiDeletedAt: true, status: true },
  });
  if (!t) return NextResponse.json({ error: "응시 기록이 없어요" }, { status: 404 });
  if (t.studentId) return NextResponse.json({ error: "이미 학생으로 등록했어요" }, { status: 409 });
  if (t.status !== "submitted") return NextResponse.json({ error: "시험을 제출한 뒤에 등록할 수 있어요" }, { status: 400 });
  if (t.piiDeletedAt || !t.name || !t.grade) {
    return NextResponse.json({ error: "응시자 이름·학년이 없어 등록할 수 없어요" }, { status: 400 });
  }
  const body = await request.json().catch(() => ({}));

  if (body.mode === "link") {
    const student = typeof body.studentId === "string"
      ? await prisma.studentProfile.findUnique({ where: { id: body.studentId }, select: { id: true } })
      : null;
    if (!student) return NextResponse.json({ error: "학생을 찾을 수 없어요" }, { status: 404 });
    await prisma.placementTest.update({ where: { id }, data: { studentId: student.id, registeredAt: new Date() } });
    return NextResponse.json({ ok: true });
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
    return NextResponse.json({ error: "아이디는 영문·숫자 3~30자로 적어 주세요" }, { status: 400 });
  }
  if (await prisma.user.findUnique({ where: { username }, select: { id: true } })) {
    return NextResponse.json({ error: "이미 쓰는 아이디예요" }, { status: 409 });
  }
  let cls: { id: string; centerId: string | null } | null = null;
  if (typeof body.classId === "string" && body.classId) {
    cls = await prisma.class.findUnique({ where: { id: body.classId }, select: { id: true, centerId: true } });
    if (!cls) return NextResponse.json({ error: "반을 찾을 수 없어요" }, { status: 404 });
    if (!(await canAccessClass(staff, cls.id))) return NextResponse.json({ error: "담당 반이 아닙니다" }, { status: 403 });
  }

  const tempPassword = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const passwordHash = await hashPassword(tempPassword);
  const name = t.name;
  const grade = t.grade;
  const student = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { username, passwordHash, role: "student" } });
    const profile = await tx.studentProfile.create({
      data: {
        userId: user.id,
        name,
        grade,
        parentPhone: t.parentPhone,
        status: cls ? "enrolled" : "guest",
        centerId: cls?.centerId ?? null,
      },
    });
    if (cls) await tx.enrollment.create({ data: { studentId: profile.id, classId: cls.id, status: "active" } });
    await tx.placementTest.update({ where: { id }, data: { studentId: profile.id, registeredAt: new Date() } });
    return profile;
  });
  return NextResponse.json({ ok: true, studentId: student.id, username, tempPassword }, { status: 201 });
}
