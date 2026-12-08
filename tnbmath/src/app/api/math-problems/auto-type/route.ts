import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { classifyMathTypes } from "@/lib/claude";
import { autoTypeSystem, autoTypeUser, candidatesFor, readAutoTypeAnswer, typeGradeFor, type AutoTypeProblem } from "@/lib/math-auto-type";

export const maxDuration = 120;

const PER_REQUEST = 20; // 한 번 부를 때 다루는 문제 수(화면이 left가 0이 될 때까지 다시 부른다)
const PER_CALL = 10; // AI 한 번에 묻는 문제 수

// 유형이 빈 문제에 AI가 유형코드를 붙여 바로 저장한다(틀리면 문제은행 '고치기'에서 바꾼다).
// body: { ids?: 이 문제들만, skipIds?: 이미 시도했지만 못 붙인 문제 }
// 답: { updated, failedIds, left: 아직 남은 유형 빈 문제 수(ids가 있으면 그 안에서) }
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "AI 키(ANTHROPIC_API_KEY)가 설정되지 않았어요." }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 2000) : []);
  const ids = strs(body?.ids);
  const skipIds = strs(body?.skipIds);

  const whereFor = (skip: string[]) => ({
    typeCode: null,
    id: { ...(ids.length ? { in: ids } : {}), ...(skip.length ? { notIn: skip } : {}) },
  });
  const rows: AutoTypeProblem[] = await prisma.mathProblem.findMany({
    where: whereFor(skipIds),
    select: { id: true, grade: true, unit: true, problemLatex: true },
    orderBy: { createdAt: "asc" },
    take: PER_REQUEST,
  });

  // 같은 학년끼리 묶어 같은 후보 목록으로 묻는다
  const groups = new Map<string, AutoTypeProblem[]>();
  for (const r of rows) {
    // 단원으로 본 학년(저장된 학년이 단원과 안 맞으면 단원 쪽). 모르면 한데 묶고, 후보는 단원 이름 글자로 고른다
    const key = typeGradeFor(r) ?? "?";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  let updated = 0;
  const failedIds: string[] = [];
  let lastError: string | null = null;
  for (const list of groups.values()) {
    for (let i = 0; i < list.length; i += PER_CALL) {
      const chunk = list.slice(i, i + PER_CALL);
      const hint = chunk.map((c) => `${c.unit ?? ""} ${c.problemLatex.slice(0, 120)}`).join(" ");
      const cands = candidatesFor(typeGradeFor(chunk[0]), hint, 250);
      const allowed = new Set(cands.map((c) => c.code));
      let got = new Map<string, string>();
      try {
        got = readAutoTypeAnswer(await classifyMathTypes(autoTypeSystem(cands), autoTypeUser(chunk)), chunk.map((c) => c.id), allowed);
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
      for (const p of chunk) {
        const code = got.get(p.id);
        if (!code) {
          failedIds.push(p.id);
          continue;
        }
        const r = await prisma.mathProblem.updateMany({ where: { id: p.id, typeCode: null }, data: { typeCode: code } });
        updated += r.count;
      }
    }
  }
  if (rows.length && !updated && lastError) return NextResponse.json({ error: lastError }, { status: 502 });

  const left = await prisma.mathProblem.count({ where: whereFor([...skipIds, ...failedIds]) });
  return NextResponse.json({ updated, failedIds, left });
}
