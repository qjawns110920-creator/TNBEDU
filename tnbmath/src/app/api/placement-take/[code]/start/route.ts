import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { validateProfile } from "@/lib/placement";
import { loadByCode, NOT_FOUND } from "@/lib/placement-take";

// 응시자 정보 + 개인정보 동의 → 시험 시작. body: { name, grade, school?, parentPhone, consent: true }
export async function POST(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await loadByCode(code);
  if (!t) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  const profile = validateProfile((await request.json().catch(() => null)) ?? {});
  if (typeof profile === "string") return NextResponse.json({ error: profile }, { status: 400 });
  const now = new Date();
  await prisma.placementTest.update({
    where: { id: t.id },
    data: { ...profile, consentAt: now, status: "in_progress", ...(t.consentAt ? {} : { startedAt: now }) },
  });
  return NextResponse.json({ ok: true });
}
