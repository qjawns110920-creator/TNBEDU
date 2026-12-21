import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff, isAdmin } from "@/lib/api-auth";
import { checkImportItem, type ImportItem } from "@/lib/bank-import";
import { decodeMathImage } from "@/lib/math-image";
import { assertImageStorage, storeMathImage } from "@/lib/math-image-store";
import { duplicateKey } from "@/lib/math-duplicate";
import { fitAnswer } from "@/lib/math-answer-fill";

// 문제 묶음 가져오기(관리자 전용, AI 비용 없음).
// ① 검사: { dryRun: true, items: [문항(그림 빼고)...] } → { results: [{ ok, error?, warnings?, duplicateOf?, grade?, typeCode? }] }
// ② 넣기: { item: 문항(그림 포함) } → { status: "created" | "duplicate", id }
//    한 번에 한 문항(요청 크기 4.5MB 제한). 같은 문제가 이미 있으면 넣지 않는다(다시 올려도 두 번 안 들어감).
const MAX_CHECK = 500;

// 같은 문제 찾기: 비교 글자가 같거나, 출처·쪽·번호가 같은 문제.
// 쪽을 함께 보는 까닭: 교재는 쪽(단원)마다 번호가 1번부터 다시 시작한다(쪽이 없는 기출은 출처+번호 그대로).
const numKey = (source: string | null, page: number | null, number: number | null) => `${source}|${page ?? ""}|${number}`;
async function findExisting(items: ImportItem[]): Promise<(string | null)[]> {
  const keys = items.map((it) => duplicateKey(it.problemLatex));
  const sources = [...new Set(items.map((it) => it.source))];
  const select = { id: true, dupKey: true, source: true, number: true, sourcePage: true } as const;
  const [byKey, bySource] = await Promise.all([
    prisma.mathProblem.findMany({ where: { dupKey: { in: [...new Set(keys)] } }, select }),
    prisma.mathProblem.findMany({ where: { source: { in: sources }, number: { not: null } }, select }),
  ]);
  const keyMap = new Map(byKey.map((p) => [p.dupKey, p.id]));
  const numMap = new Map(bySource.map((p) => [numKey(p.source, p.sourcePage, p.number), p.id]));
  return items.map((it, i) => keyMap.get(keys[i]) ?? (it.number != null ? numMap.get(numKey(it.source, it.page, it.number)) : undefined) ?? null);
}

export async function POST(request: NextRequest) {
  const user = await requireStaff();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "원장님(관리자)만 쓸 수 있어요" }, { status: 403 });
  const body = await request.json().catch(() => null);

  if (body?.dryRun === true) {
    const raw = Array.isArray(body.items) ? (body.items as unknown[]) : [];
    if (raw.length === 0) return NextResponse.json({ error: "문항이 없어요" }, { status: 400 });
    if (raw.length > MAX_CHECK) return NextResponse.json({ error: `한 번에 ${MAX_CHECK}문항까지 검사해요` }, { status: 400 });
    const checks = raw.map((r) => checkImportItem(r));
    const okItems = checks.flatMap((c) => (c.ok ? [c.item] : []));
    const existing = okItems.length ? await findExisting(okItems) : [];
    let k = 0;
    const results = checks.map((c) =>
      c.ok
        ? { ok: true, warnings: c.warnings, duplicateOf: existing[k++], grade: c.item.grade, typeCode: c.item.typeCode }
        : { ok: false, error: c.error }
    );
    return NextResponse.json({ results });
  }

  const c = checkImportItem(body?.item);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  const it = c.item;
  const [dup] = await findExisting([it]);
  if (dup) return NextResponse.json({ status: "duplicate", id: dup });

  const figure = it.figure ? decodeMathImage(it.figure) : null;
  if (typeof figure === "string") return NextResponse.json({ error: `그림: ${figure}` }, { status: 400 });
  if (figure) {
    try {
      assertImageStorage();
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 503 });
    }
  }

  const problem = await prisma.$transaction(async (tx) => {
    const figureImageId = figure ? await storeMathImage(figure, tx) : undefined;
    return tx.mathProblem.create({
      data: {
        source: it.source,
        sourceType: it.sourceType,
        grade: it.grade,
        unit: it.unit,
        typeCode: it.typeCode,
        difficulty: it.difficulty,
        number: it.number,
        label: it.label,
        sourcePage: it.page,
        problemLatex: it.problemLatex,
        dupKey: duplicateKey(it.problemLatex),
        solution: it.solution,
        ...(it.answer ? { answer: fitAnswer(it.answer, it.problemLatex, true), answerSource: "정답지" } : {}),
        ...(figureImageId ? { figureImageId } : {}),
      },
      select: { id: true },
    });
  });
  return NextResponse.json({ status: "created", id: problem.id }, { status: 201 });
}
