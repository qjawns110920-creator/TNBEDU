import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { giveBook, staffStudentBooks } from "@/lib/textbook-server";

// 학생이 받은 교재와 진도, 줄 수 있는 교재
export async function GET(_request: NextRequest, { params }: { params: Promise<{ studentId: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { studentId } = await params;
  const r = await staffStudentBooks(staff, studentId);
  if (!r) return NextResponse.json({ error: "학생을 찾을 수 없거나 담당 학생이 아니에요" }, { status: 404 });
  return NextResponse.json(r);
}

// 교재 주기: body { worksheetId, classId }
export async function POST(request: NextRequest, { params }: { params: Promise<{ studentId: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { studentId } = await params;
  const body = await request.json().catch(() => null);
  if (typeof body?.worksheetId !== "string" || typeof body?.classId !== "string") {
    return NextResponse.json({ error: "교재와 반을 골라 주세요" }, { status: 400 });
  }
  const r = await giveBook(staff, studentId, { worksheetId: body.worksheetId, classId: body.classId });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r, { status: 201 });
}
