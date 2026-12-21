import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { loadStaffBook, makeBookWrongSheet } from "@/lib/textbook-server";

// 선택한 쪽 오답학습지: body { pages: number[] } → 그 쪽들의 X 문제로 학습지를 만들어 이 학생에게 숙제로 낸다
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; studentId: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id, studentId } = await params;
  const r = await loadStaffBook(staff, id, studentId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const body = await request.json().catch(() => null);
  const pages: number[] = Array.isArray(body?.pages) ? body.pages.filter((p: unknown) => Number.isInteger(p) && (p as number) >= 0) : [];
  if (!pages.length) return NextResponse.json({ error: "쪽을 골라 주세요" }, { status: 400 });
  const made = await makeBookWrongSheet(staff, r.assignment, studentId, pages);
  if ("error" in made) return NextResponse.json({ error: made.error }, { status: made.status });
  return NextResponse.json(made, { status: 201 });
}
