import { NextRequest, NextResponse } from "next/server";
import { canAccessClass, requireStaff } from "@/lib/api-auth";
import { createClassClinics } from "@/lib/wrong-clinic-server";
import { clampPerWrong, DEFAULT_CLINIC_PERIOD, isClinicPeriod } from "@/lib/wrong-clinic";

// 반 학생 모두 오답 클리닉: POST { period, per } → 학생마다 따로 학습지를 만들어 각자에게 숙제로 낸다.
export const maxDuration = 120;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  if (!(await canAccessClass(staff, id))) return NextResponse.json({ error: "담당 반이 아닙니다" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const results = await createClassClinics(staff, id, isClinicPeriod(body?.period) ? body.period : DEFAULT_CLINIC_PERIOD, clampPerWrong(body?.per));
  return NextResponse.json({ results });
}
