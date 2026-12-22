import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { createBook, listBooks, listBookSources } from "@/lib/textbook-server";
import { libraryBooks } from "@/lib/textbook-library";

// 교재 목록 + 교재로 만들 수 있는 출처(문제은행의 '교재' 문제)
// ?library=1 → 수업 준비 → 교재 목록(받은 학생 수·해설강의 수), &trash=1 이면 지운 교재
export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const sp = request.nextUrl.searchParams;
  if (sp.get("library")) {
    const [books, trash, sources] = await Promise.all([libraryBooks(staff), libraryBooks(staff, true), listBookSources()]);
    return NextResponse.json({ books, trash, sources });
  }
  const [books, sources] = await Promise.all([listBooks(), listBookSources()]);
  return NextResponse.json({ books, sources });
}

// 교재 만들기: body { source, title?, grade? } — 그 출처의 교재 문제를 쪽·번호 순서로 묶는다
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const source = typeof body?.source === "string" ? body.source.trim() : "";
  if (!source) return NextResponse.json({ error: "출처를 골라 주세요" }, { status: 400 });
  const r = await createBook({
    source,
    title: typeof body?.title === "string" ? body.title : "",
    grade: typeof body?.grade === "string" && body.grade.trim() ? body.grade.trim() : null,
    createdById: staff.sub,
  });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(r, { status: 201 });
}
