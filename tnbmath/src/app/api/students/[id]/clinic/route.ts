import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/api-auth";
import { createClinic, loadClinicPlan } from "@/lib/wrong-clinic-server";
import { clampPerWrong, DEFAULT_CLINIC_PERIOD, isClinicPeriod } from "@/lib/wrong-clinic";

// 오답 클리닉(src/lib/wrong-clinic.ts)
// GET  ?period=7|14|30|all&per=1~3 → 미리보기(오답마다 넣을 문제). 저장하지 않는다.
// POST { classId, title?, groups: [{ answerIds, problemIds }] } → 학습지를 만들고 그 학생에게만 숙제로 낸다.
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const sp = new URL(request.url).searchParams;
  const p = sp.get("period");
  const plan = await loadClinicPlan(staff, id, isClinicPeriod(p) ? p : DEFAULT_CLINIC_PERIOD, clampPerWrong(sp.get("per")));
  if (!plan) return NextResponse.json({ error: "학생을 찾을 수 없거나 담당 학생이 아니에요" }, { status: 404 });
  return NextResponse.json(plan);
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const groups = (Array.isArray(body?.groups) ? body.groups : []).slice(0, 200).map((g: { answerIds?: unknown; problemIds?: unknown }) => ({ answerIds: strs(g?.answerIds), problemIds: strs(g?.problemIds) }));
  const r = await createClinic(staff, id, { classId: String(body?.classId ?? ""), title: typeof body?.title === "string" ? body.title : undefined, groups });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r, { status: 201 });
}
