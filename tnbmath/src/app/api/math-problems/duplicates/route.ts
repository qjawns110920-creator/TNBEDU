import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { duplicateKey, findDuplicate, type DuplicateCandidate } from "@/lib/math-duplicate";

// 확인 목록의 문제가 이미 문제은행에 있는지 검사(저장 전 경고용)
// body: { source?: string, items: [{ key: string, problemLatex: string }] }
// → { matches: { [key]: { id, label, similarity } } }  (같은 문제가 있는 것만)
// 읽는 행 수를 줄이려고 ① 비교 글자가 완전히 같은 문제(색인)와 ② 출처가 같은 문제만 비교한다.
const MAX_ITEMS = 100;

export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const items = Array.isArray(body?.items) ? (body.items as { key?: unknown; problemLatex?: unknown }[]) : [];
  const list = items
    .filter((it) => typeof it.key === "string" && typeof it.problemLatex === "string" && it.problemLatex.trim())
    .slice(0, MAX_ITEMS)
    .map((it) => ({ key: it.key as string, dupKey: duplicateKey(it.problemLatex as string) }));
  if (list.length === 0) return NextResponse.json({ matches: {} });

  const source = typeof body?.source === "string" && body.source.trim() ? body.source.trim() : null;
  const select = { id: true, dupKey: true, source: true, number: true, problemLatex: true } as const;
  const [exact, sameSource] = await Promise.all([
    prisma.mathProblem.findMany({ where: { dupKey: { in: [...new Set(list.map((x) => x.dupKey))] } }, select }),
    source ? prisma.mathProblem.findMany({ where: { source }, select, take: 1000 }) : Promise.resolve([]),
  ]);
  const seen = new Set<string>();
  const candidates: DuplicateCandidate[] = [];
  for (const p of [...exact, ...sameSource]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const label = [p.source, p.number != null ? `${p.number}번` : null].filter(Boolean).join(" ") || "출처 없는 문제";
    // 예전에 저장돼 비교 글자가 없는 문제는 그 자리에서 만든다
    candidates.push({ id: p.id, key: p.dupKey ?? duplicateKey(p.problemLatex), label });
  }

  const matches: Record<string, { id: string; label: string; similarity: number }> = {};
  for (const it of list) {
    const hit = findDuplicate(it.dupKey, candidates);
    if (hit) matches[it.key] = { ...hit, similarity: Math.round(hit.similarity * 100) / 100 };
  }
  return NextResponse.json({ matches });
}
