import { NextResponse } from "next/server";
import { requireStaff, classScopeWhere } from "@/lib/api-auth";
import { loadAssignmentProgress } from "@/lib/assignment-status";
import { prisma } from "@/lib/db";

// 대시보드 "오늘 할 일": 확인할 주관식 답, 마감 지난 숙제의 미제출, 곧 마감인 숙제. 담당 반만(관리자는 전체).
const DAY = 24 * 60 * 60 * 1000;

export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const now = new Date();
  const scope = classScopeWhere(staff);

  // 최근 2주 안에 마감됐거나 앞으로 2일 안에 마감되는 숙제만 본다
  const rows = await loadAssignmentProgress(scope, {
    dueAt: { gte: new Date(now.getTime() - 14 * DAY), lte: new Date(now.getTime() + 2 * DAY) },
  });
  const overdue = rows
    .filter((r) => r.dueAt && r.dueAt < now && r.missing.length > 0)
    .sort((a, b) => (b.dueAt?.getTime() ?? 0) - (a.dueAt?.getTime() ?? 0));
  const dueSoon = rows
    .filter((r) => r.dueAt && r.dueAt >= now)
    .sort((a, b) => (a.dueAt?.getTime() ?? 0) - (b.dueAt?.getTime() ?? 0));

  const reviewCount = await prisma.answer.count({
    where: { needsReview: true, submission: { assignment: { class: scope } } },
  });
  const pick = (r: (typeof rows)[number]) => ({
    id: r.id,
    title: r.title,
    className: r.className,
    dueAt: r.dueAt,
    total: r.total,
    submittedCount: r.submittedCount,
    missing: r.missing,
  });
  return NextResponse.json({ reviewCount, overdue: overdue.map(pick), dueSoon: dueSoon.map(pick) });
}
