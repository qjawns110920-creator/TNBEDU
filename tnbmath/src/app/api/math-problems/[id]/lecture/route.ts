import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { parseLectureInput } from "@/lib/lecture-video";
import { attachLecture, detachLecture, lectureOfProblem } from "@/lib/lecture-video-server";

// 문제 하나의 해설강의: GET 보기(재생 주소) · PUT 붙이기/바꾸기 · DELETE 빼기
// PUT body: { url: 유튜브 링크 } | { r2Key: upload-url이 준 key } | { videoId: 이미 올린 영상 }, title?(비면 문제 정보로)
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  if (!(await requireStaff())) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const lecture = await lectureOfProblem(id);
  if (lecture === "no-problem") return NextResponse.json({ error: "문제를 찾을 수 없어요" }, { status: 404 });
  return NextResponse.json({ lecture });
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  if (!(await requireStaff())) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const input = parseLectureInput(body);
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });
  const r = await attachLecture(id, input, typeof body?.title === "string" ? body.title : undefined);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await requireStaff())) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  if (!(await detachLecture(id))) return NextResponse.json({ error: "문제를 찾을 수 없어요" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
