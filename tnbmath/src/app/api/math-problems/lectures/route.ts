import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { planBulk } from "@/lib/lecture-video";
import { bulkLectures, lectureDetails, lectureFlags, listLectureVideos, watchedBy } from "@/lib/lecture-video-server";

// GET ?ids=a,b,c → { flags: { 문제id: 영상id } } (채점 화면의 ▶ 색)
// GET ?ids=…&detail=1 → { details: { 문제id: { videoId, provider, url(유튜브만), title } } } (쪽별 한꺼번에)
// GET ?ids=…&student=학생id → flags와 함께 { watched: { 영상id: { percent, completed } } } (채점 화면에서 "봤음")
// GET ?videos=1  → { videos: [...] } (이미 올린 해설강의 고르기)
// PUT { rows: [{ problemId, url }] } → 교재 쪽별 한꺼번에(유튜브 링크, 빈 칸은 빼기)
export async function GET(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  if (sp.get("videos")) return NextResponse.json({ videos: await listLectureVideos() });
  const ids = (sp.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 3000);
  if (sp.get("detail")) return NextResponse.json({ details: await lectureDetails(ids) });
  const flags = await lectureFlags(ids);
  const student = sp.get("student");
  if (student) return NextResponse.json({ flags, watched: await watchedBy(student, Object.values(flags)) });
  return NextResponse.json({ flags });
}

export async function PUT(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const plan = planBulk(body?.rows);
  if ("error" in plan) return NextResponse.json({ error: plan.error }, { status: 400 });
  const r = await bulkLectures(plan);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
