// 학부모 리포트 링크(/r/토큰) 규칙 — 2026-12-04 원장님 결정: PDF + 링크, 링크는 30일 뒤 만료, 선생님이 언제든 끔
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/api-auth";
import type { SessionPayload } from "@/lib/auth";

export const SHARE_TTL_DAYS = 30;

// 32바이트 무작위 → 43자. 추측해서 맞힐 수 없다(2^256 가지).
export function newShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function shareUsable(s: { revokedAt: Date | null; expiresAt: Date }, now: Date): boolean {
  return !s.revokedAt && s.expiresAt.getTime() > now.getTime();
}

export function isTokenShape(t: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(t);
}

// 이 선생님이 볼 수 있는 학생만 골라낸다(관리자는 전체, 담당자는 본인 담당반 학생)
export async function allowedStudentIds(staff: SessionPayload, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  if (isAdmin(staff)) {
    const rows = await prisma.studentProfile.findMany({ where: { id: { in: ids } }, select: { id: true } });
    return new Set(rows.map((r) => r.id));
  }
  const rows = await prisma.enrollment.findMany({
    where: { studentId: { in: ids }, class: { teacherId: staff.sub } },
    select: { studentId: true },
  });
  return new Set(rows.map((r) => r.studentId));
}
