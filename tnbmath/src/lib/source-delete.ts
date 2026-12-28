// 출처로 한꺼번에 지우기 — 서버 쪽(미리보기와 실제 지우기). 원장님만 쓴다.
// 운영 DB는 한 번에 넘길 값 개수가 작아서(P2029) 많은 id는 db-batch로 나눠 묻고 나눠 지운다.
// 중간에 끊겨도 같은 버튼을 다시 누르면 남은 것만 지운다(매번 처음부터 다시 계산).
import { prisma } from "@/lib/db";
import { batches, findInBatches } from "@/lib/db-batch";
import { deleteObjects, isR2Configured } from "@/lib/r2";
import { blockersOf, imagesToDelete, specImageId, splitWorksheets } from "@/lib/source-delete-plan";

// 문제은행의 출처 목록(문제 수 많은 순)
export async function listSources() {
  const rows = await prisma.mathProblem.groupBy({ by: ["source", "sourceType"], where: { source: { not: null } }, _count: { _all: true } });
  const map = new Map<string, { source: string; total: number; types: string[] }>();
  for (const r of rows) {
    const s = r.source!;
    const cur = map.get(s) ?? { source: s, total: 0, types: [] };
    cur.total += r._count._all;
    if (r.sourceType && !cur.types.includes(r.sourceType)) cur.types.push(r.sourceType);
    map.set(s, cur);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.source.localeCompare(b.source, "ko"));
}

async function analyze(source: string) {
  const problems = await prisma.mathProblem.findMany({
    where: { source },
    select: { id: true, cropImageId: true, figureImageId: true, figureRedrawImageId: true, lectureVideoId: true },
  });
  const ids = problems.map((p) => p.id);
  const idSet = new Set(ids);

  // 이 문제를 쓰는 학습지·교재
  const items = await findInBatches(ids, (chunk) =>
    prisma.worksheetItem.findMany({ where: { mathProblemId: { in: chunk } }, select: { worksheetId: true } })
  );
  const wsIds = [...new Set(items.map((i) => i.worksheetId))];
  // 같은 출처 이름의 교재는 문항이 없어도 함께 본다
  const sameSource = await prisma.worksheet.findMany({ where: { source, isBook: true }, select: { id: true } });
  for (const w of sameSource) if (!wsIds.includes(w.id)) wsIds.push(w.id);
  const worksheets = await findInBatches(wsIds, (chunk) =>
    prisma.worksheet.findMany({
      where: { id: { in: chunk } },
      select: { id: true, title: true, isBook: true, source: true, deletedAt: true, items: { select: { mathProblemId: true } } },
    })
  );
  const { own, others } = splitWorksheets(
    source,
    idSet,
    worksheets.map((w) => ({ ...w, problemIds: w.items.map((i) => i.mathProblemId) }))
  );
  const ownIds = own.map((w) => w.id);

  // 막는 것: 학생에게 준 교재, 책, 입학테스트
  const given = ownIds.length
    ? await prisma.assignment.findMany({ where: { assessment: { worksheetId: { in: ownIds } } }, select: { assessment: { select: { worksheetId: true } } } })
    : [];
  const givenBooks = own
    .map((w) => ({ title: w.title, count: given.filter((g) => g.assessment.worksheetId === w.id).length }))
    .filter((g) => g.count > 0);
  const books = await prisma.book.findMany({ select: { title: true, themes: true } });
  const printBooks = books.filter((b) => {
    try {
      const themes = JSON.parse(b.themes) as { worksheetId?: string }[];
      return Array.isArray(themes) && themes.some((t) => t && typeof t.worksheetId === "string" && ownIds.includes(t.worksheetId));
    } catch {
      return false;
    }
  });
  const placements = ownIds.length
    ? await prisma.placementTest.findMany({ where: { worksheetId: { in: ownIds } }, select: { worksheet: { select: { title: true } } } })
    : [];
  const blockers = blockersOf({
    others,
    givenBooks,
    printBooks,
    placements: placements.map((p) => ({ title: p.worksheet.title })),
  });

  // 그림: 남는 문제(다른 출처·변형 문제)가 쓰는 것은 남긴다
  const imgIds = [...new Set(problems.flatMap((p) => [p.cropImageId, p.figureImageId, p.figureRedrawImageId]).filter((x): x is string => !!x))];
  const keptRefs = new Set<string>();
  for (const chunk of batches(imgIds, 130)) {
    const users = await prisma.mathProblem.findMany({
      where: {
        NOT: { source },
        OR: [{ cropImageId: { in: chunk } }, { figureImageId: { in: chunk } }, { figureRedrawImageId: { in: chunk } }],
      },
      select: { cropImageId: true, figureImageId: true, figureRedrawImageId: true },
    });
    for (const u of users) for (const id of [u.cropImageId, u.figureImageId, u.figureRedrawImageId]) if (id) keptRefs.add(id);
  }
  const variants = await findInBatches(ids, (chunk) =>
    prisma.mathProblem.findMany({ where: { variantOfId: { in: chunk }, NOT: { source } }, select: { id: true, figureSpec: true } })
  );
  for (const v of variants) {
    const s = specImageId(v.figureSpec);
    if (s) keptRefs.add(s);
  }
  const images = imagesToDelete(problems, keptRefs);
  const favorites = (
    await findInBatches(ids, (chunk) => prisma.problemFavorite.findMany({ where: { problemId: { in: chunk } }, select: { problemId: true } }))
  ).length;

  return {
    ids,
    ownIds,
    images,
    blockers,
    summary: {
      source,
      problems: ids.length,
      textbooks: own.map((w) => ({ title: w.title, inTrash: !!w.deletedAt })),
      images: images.length,
      favorites,
      lectures: problems.filter((p) => p.lectureVideoId).length,
      variants: variants.length,
      blockers,
    },
  };
}

export async function previewSourceDelete(source: string) {
  return (await analyze(source)).summary;
}

export async function deleteSource(source: string) {
  const a = await analyze(source);
  if (!a.ids.length && !a.ownIds.length) return { error: "이 출처의 문제가 없어요", status: 404 } as const;
  if (a.blockers.length) return { error: a.blockers.join(" "), status: 409 } as const;

  // R2 파일 이름은 그림 줄을 지우기 전에 모아 둔다
  const keys = (
    await findInBatches(a.images, (chunk) => prisma.mathImage.findMany({ where: { id: { in: chunk } }, select: { storageKey: true } }))
  )
    .map((i) => i.storageKey)
    .filter((k): k is string => !!k);

  // 1) 그 출처로 만든 교재(문항은 함께 지워짐)  2) 변형 문제의 원본 연결 끊기  3) 문제(즐겨찾기는 함께 지워짐)  4) 그림
  for (const chunk of batches(a.ownIds)) await prisma.worksheet.deleteMany({ where: { id: { in: chunk } } });
  for (const chunk of batches(a.ids)) await prisma.mathProblem.updateMany({ where: { variantOfId: { in: chunk }, NOT: { source } }, data: { variantOfId: null } });
  let problems = 0;
  for (const chunk of batches(a.ids)) problems += (await prisma.mathProblem.deleteMany({ where: { id: { in: chunk }, source } })).count;
  for (const chunk of batches(a.images)) await prisma.mathImage.deleteMany({ where: { id: { in: chunk } } });

  // 저장소 파일 지우기는 실패해도 괜찮다(연결이 끊긴 파일만 남고 화면에는 안 보인다)
  let filesFailed = false;
  if (keys.length && isR2Configured()) {
    try {
      for (const chunk of batches(keys, 1000)) await deleteObjects(chunk);
    } catch {
      filesFailed = true;
    }
  }
  return { ok: true, problems, textbooks: a.ownIds.length, images: a.images.length, filesFailed } as const;
}
