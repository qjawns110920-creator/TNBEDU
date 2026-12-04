import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { isValidPeriod } from "@/lib/report-format";
import { allowedStudentIds, newShareToken, SHARE_TTL_DAYS } from "@/lib/report-share";

// 학부모 리포트 링크
// GET ?studentIds=a,b&kind&key → 지금 쓸 수 있는 링크들 { shares: { [studentId]: {...} } }
// POST { studentIds, kind, key } → 쓸 수 있는 링크가 없는 학생만 새로 만들고 전체를 돌려준다

const pick = (s: { id: string; studentId: string; token: string; expiresAt: Date; viewCount: number; lastViewedAt: Date | null }) => ({
  id: s.id,
  token: s.token,
  expiresAt: s.expiresAt.toISOString(),
  viewCount: s.viewCount,
  lastViewedAt: s.lastViewedAt?.toISOString() ?? null,
});

async function activeShares(studentIds: string[], kind: string, key: string) {
  const rows = await prisma.reportShare.findMany({
    where: { studentId: { in: studentIds }, periodKind: kind, periodKey: key, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  const out: Record<string, ReturnType<typeof pick>> = {};
  for (const r of rows) if (!(r.studentId in out)) out[r.studentId] = pick(r);
  return out;
}

function parse(kind: unknown, key: unknown, ids: unknown): { kind: string; key: string; ids: string[] } | null {
  const list = Array.isArray(ids) ? ids : typeof ids === "string" ? ids.split(",") : [];
  const clean = [...new Set(list.filter((x): x is string => typeof x === "string" && !!x))].slice(0, 200);
  if (!clean.length || !isValidPeriod(kind, key)) return null;
  return { kind: kind as string, key: key as string, ids: clean };
}

export async function GET(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const sp = request.nextUrl.searchParams;
  const q = parse(sp.get("kind"), sp.get("key"), sp.get("studentIds"));
  if (!q) return NextResponse.json({ error: "학생과 기간이 필요해요" }, { status: 400 });
  const allowed = await allowedStudentIds(staff, q.ids);
  return NextResponse.json({ shares: await activeShares([...allowed], q.kind, q.key) });
}

export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const b = await request.json().catch(() => ({}));
  const q = parse(b.kind, b.key, b.studentIds);
  if (!q) return NextResponse.json({ error: "학생과 기간이 필요해요" }, { status: 400 });
  const allowed = [...(await allowedStudentIds(staff, q.ids))];
  if (allowed.length !== q.ids.length) return NextResponse.json({ error: "담당 학생이 아닌 학생이 있어요" }, { status: 403 });

  const have = await activeShares(allowed, q.kind, q.key);
  const expiresAt = new Date(Date.now() + SHARE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const missing = allowed.filter((id) => !(id in have));
  if (missing.length) {
    await prisma.reportShare.createMany({
      data: missing.map((studentId) => ({
        token: newShareToken(),
        studentId,
        periodKind: q.kind,
        periodKey: q.key,
        createdById: staff.sub,
        expiresAt,
      })),
    });
  }
  return NextResponse.json({ shares: await activeShares(allowed, q.kind, q.key) });
}
