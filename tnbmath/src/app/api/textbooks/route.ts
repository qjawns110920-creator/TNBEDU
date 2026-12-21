import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { createBook, listBooks, listBookSources } from "@/lib/textbook-server";

// 교재 목록 + 교재로 만들 수 있는 출처(문제은행의 '교재' 문제)
export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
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
