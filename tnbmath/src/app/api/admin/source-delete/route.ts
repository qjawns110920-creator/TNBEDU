import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { confirmMatches } from "@/lib/source-delete-plan";
import { deleteSource, listSources, previewSourceDelete } from "@/lib/source-delete";

// 출처로 한꺼번에 지우기(원장님 전용)
// GET → 출처 목록 / GET ?source=이름 → 무엇이 지워지나 / POST {source, confirm} → 지우기(confirm은 출처 이름 그대로)
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function admin() {
  const user = await getCurrentUser();
  return user && user.role === "admin" ? user : null;
}

export async function GET(request: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const source = request.nextUrl.searchParams.get("source");
  if (!source) return NextResponse.json({ sources: await listSources() });
  return NextResponse.json({ preview: await previewSourceDelete(source) });
}

export async function POST(request: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { source?: unknown; confirm?: unknown } | null;
  if (!body || typeof body.source !== "string" || typeof body.confirm !== "string")
    return NextResponse.json({ error: "요청 모양이 맞지 않아요" }, { status: 400 });
  if (!confirmMatches(body.source, body.confirm)) return NextResponse.json({ error: "확인 글자가 출처 이름과 달라요" }, { status: 400 });
  const r = await deleteSource(body.source);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
