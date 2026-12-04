import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { loadStudentReports } from "@/lib/student-report";
import { isTokenShape, shareUsable } from "@/lib/report-share";
import type { Period } from "@/lib/report-format";

export const maxDuration = 30;

const GONE = "링크가 만료되었거나 꺼졌어요. 학원에 새 링크를 요청해 주세요.";

// 학부모 리포트 보기(로그인 없음). 토큰이 맞고 꺼지지 않았고 기한 안일 때만 그 학생·그 기간 리포트를 준다.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isTokenShape(token)) return NextResponse.json({ error: GONE }, { status: 404 });
  const share = await prisma.reportShare.findUnique({ where: { token } });
  const now = new Date();
  if (!share || !shareUsable(share, now)) return NextResponse.json({ error: GONE }, { status: 404 });

  const [report] = await loadStudentReports([share.studentId], { kind: share.periodKind, key: share.periodKey } as Period);
  if (!report) return NextResponse.json({ error: GONE }, { status: 404 });
  await prisma.reportShare.update({ where: { id: share.id }, data: { viewCount: { increment: 1 }, lastViewedAt: now } });
  return NextResponse.json(
    { report, expiresAt: share.expiresAt.toISOString() },
    { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } }
  );
}
