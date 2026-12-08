import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { checkGradeType } from "@/lib/math-unit-grade";

// 학년·유형 일괄 점검: 단원 이름으로 본 학년과 저장된 학년·유형이 안 맞는 문제를 찾는다(AI 없음).
// GET → { problems: [{ id, source, number, grade, unit, preview, fix: { grade, clearType, reasons } }], scanned, limited }
// POST { ids } → 체크한 문제만 학년을 고치고, 유형이 안 맞으면 유형을 비운다(화면이 이어서 'AI로 유형 붙이기'를 돌림)
//   → { updated, retypeIds }
const MAX = 5000;

export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const rows = await prisma.mathProblem.findMany({
    where: { unit: { not: null } },
    select: { id: true, source: true, number: true, grade: true, unit: true, typeCode: true, problemLatex: true },
    orderBy: { createdAt: "desc" },
    take: MAX,
  });
  const problems = rows.flatMap((r) => {
    const fix = checkGradeType(r);
    return fix
      ? [{ id: r.id, source: r.source, number: r.number, grade: r.grade, unit: r.unit, preview: r.problemLatex.slice(0, 90), fix }]
      : [];
  });
  return NextResponse.json({ problems, scanned: rows.length, limited: rows.length === MAX });
}

export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x: unknown): x is string => typeof x === "string").slice(0, MAX) : [];
  if (!ids.length) return NextResponse.json({ updated: 0, retypeIds: [] });
  const rows = await prisma.mathProblem.findMany({
    where: { id: { in: ids } },
    select: { id: true, grade: true, unit: true, typeCode: true },
  });
  let updated = 0;
  const retypeIds: string[] = [];
  for (const r of rows) {
    // 화면에서 본 뒤 바뀌었을 수 있어 서버에서 다시 판단한다
    const fix = checkGradeType(r);
    if (!fix) continue;
    await prisma.mathProblem.update({
      where: { id: r.id },
      data: { grade: fix.grade, ...(fix.clearType ? { typeCode: null } : {}) },
    });
    updated++;
    if (fix.clearType || !r.typeCode) retypeIds.push(r.id);
  }
  return NextResponse.json({ updated, retypeIds });
}
