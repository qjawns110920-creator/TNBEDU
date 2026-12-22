import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { parseBookEdit } from "@/lib/textbook";
import { editBook, libraryBook, libraryBookStudents, libraryItemProblem, restoreBook, trashBook } from "@/lib/textbook-library";

// 수업 준비 → 교재: 학생 없이 교재 한 권
// GET            → { book, sections:[{title, pages:[{page, lectureCount, items}]}], lectureCount }
// GET ?item=문항id → { problem } (문제·해설 펼치기)
// GET ?students=1 → { students:[{studentId, name, className, assignmentId, total, marked, wrong, ...}] } (내 반 학생만)
// PATCH { title?, grade? } 이름·학년 바꾸기 / PATCH { restore: true } 휴지통에서 되살리기
// DELETE → 휴지통(학생에게 나간 교재는 409)
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const sp = request.nextUrl.searchParams;
  const item = sp.get("item");
  if (item) return NextResponse.json({ problem: await libraryItemProblem(id, item) });
  if (sp.get("students")) {
    const students = await libraryBookStudents(staff, id);
    if (!students) return NextResponse.json({ error: "교재를 찾을 수 없어요" }, { status: 404 });
    return NextResponse.json({ students });
  }
  const r = await libraryBook(id);
  if (!r) return NextResponse.json({ error: "교재를 찾을 수 없어요" }, { status: 404 });
  return NextResponse.json(r);
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (body?.restore === true) {
    const r = await restoreBook(id);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r);
  }
  const edit = parseBookEdit(body);
  if ("error" in edit) return NextResponse.json({ error: edit.error }, { status: 400 });
  const r = await editBook(id, edit);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const r = await trashBook(id);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
