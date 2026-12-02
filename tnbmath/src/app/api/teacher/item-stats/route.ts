import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff, isAdmin, canAccessClass } from "@/lib/api-auth";

// 정답률 낮은 문항 리포트. GET ?classId=(선택)&limit=
export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });

  const url = new URL(request.url);
  const classId = url.searchParams.get("classId");
  const limit = Number(url.searchParams.get("limit")) || 20;

  if (classId && !(await canAccessClass(staff, classId))) {
    return NextResponse.json({ error: "담당 반이 아닙니다" }, { status: 403 });
  }

  // 답안 범위: 특정 반 지정 시 그 반, 아니면 담당자는 본인 담당반 전체(관리자는 전부)
  const answerWhere = classId
    ? { submission: { assignment: { classId } } }
    : isAdmin(staff)
    ? {}
    : { submission: { assignment: { class: { teacherId: staff.sub } } } };
  const answers = await prisma.answer.findMany({
    where: answerWhere,
    select: { refId: true, refType: true, isCorrect: true },
  });

  // refId별 집계
  const agg = new Map<string, { refType: string; total: number; correct: number }>();
  for (const a of answers) {
    const cur = agg.get(a.refId) ?? { refType: a.refType, total: 0, correct: 0 };
    cur.total++;
    if (a.isCorrect) cur.correct++;
    agg.set(a.refId, cur);
  }

  const wIds = [...agg.entries()].filter(([, v]) => v.refType === "worksheet_item").map(([k]) => k);

  const wItems = await prisma.worksheetItem.findMany({
    where: { id: { in: wIds } },
    select: { id: true, number: true, worksheet: { select: { title: true } } },
  });
  const wMap = new Map(wItems.map((w) => [w.id, w]));

  const rows = [...agg.entries()]
    .filter(([, v]) => v.total >= 1)
    .map(([refId, v]) => {
      const w = wMap.get(refId);
      const label = w ? `${w.worksheet.title} ${w.number}번` : "삭제된 문항";
      const subject = "math";
      return {
        refId,
        refType: v.refType,
        subject,
        label: label.slice(0, 80),
        total: v.total,
        correct: v.correct,
        rate: Math.round((v.correct / v.total) * 100),
      };
    })
    .sort((a, b) => a.rate - b.rate)
    .slice(0, limit);

  return NextResponse.json({ items: rows });
}
