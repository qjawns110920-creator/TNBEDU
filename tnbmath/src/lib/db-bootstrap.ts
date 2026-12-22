// 빈 운영 DB 자동 준비: 첫 로그인 때 표가 하나도 없으면 표·색인을 만든다.
// - 표가 이미 있으면 새로 생긴 "표"는 만들고(planMissingTables), 새로 생긴 "칸"만 덧붙인다
//   (ADDED_COLUMNS 목록. ADD COLUMN만 — 기존 데이터는 그대로).
//   그 밖의 구조 변경은 인수인계서 4장 순서대로 사람이 한다.
// - 영어 앱 DB(Question·Passage 표가 있음)에 잘못 연결되면 아무것도 하지 않고 멈춘다.
// - 실행하는 문장은 모두 CREATE ... IF NOT EXISTS뿐이다(지우거나 바꾸는 문장 없음).
import { prisma } from "@/lib/db";
import { INIT_STATEMENTS } from "@/lib/init-schema.generated";

export type BootstrapPlan = "ready" | "create" | "refuse";

// 순수 함수: 지금 있는 표 이름으로 할 일을 정한다
export function planBootstrap(tables: string[]): BootstrapPlan {
  if (tables.includes("Question") || tables.includes("Passage")) return "refuse";
  if (tables.includes("User")) return "ready";
  return "create";
}

// 운영 DB가 이미 만들어진 뒤에 추가된 칸들. 여기에는 "덧붙이기"만 적는다(지우기·바꾸기 금지).
// 새 칸은 꼭 NULL 허용이거나 DEFAULT가 있어야 한다(기존 줄에 값이 없으므로).
export const ADDED_COLUMNS: { table: string; column: string; type: string }[] = [
  { table: "MathProblem", column: "figureRedrawImageId", type: "TEXT" },
  { table: "MathProblem", column: "useFigureRedraw", type: "BOOLEAN NOT NULL DEFAULT false" },
  { table: "Worksheet", column: "isPlacement", type: "BOOLEAN NOT NULL DEFAULT false" },
  { table: "TeacherComment", column: "period", type: "TEXT" },
  { table: "MathProblem", column: "variantOfId", type: "TEXT" },
  { table: "MathProblem", column: "variantKind", type: "TEXT" },
  { table: "MathProblem", column: "variantCheck", type: "TEXT" },
  { table: "Worksheet", column: "category", type: "TEXT" },
  { table: "Worksheet", column: "createdById", type: "TEXT" },
  { table: "Worksheet", column: "deletedAt", type: "DATETIME" },
  { table: "MathProblem", column: "answerSource", type: "TEXT" },
  { table: "MathProblem", column: "figureSpec", type: "TEXT" },
  { table: "WorksheetItem", column: "clinicOf", type: "TEXT" },
  { table: "Worksheet", column: "isBook", type: "BOOLEAN NOT NULL DEFAULT false" },
  { table: "Assignment", column: "isBook", type: "BOOLEAN NOT NULL DEFAULT false" },
  { table: "WorksheetItem", column: "page", type: "INTEGER" },
  { table: "WorksheetItem", column: "section", type: "TEXT" },
  { table: "WorksheetItem", column: "label", type: "TEXT" },
  { table: "MathProblem", column: "label", type: "TEXT" },
  { table: "MathProblem", column: "lectureVideoId", type: "TEXT" },
  { table: "Video", column: "purpose", type: "TEXT" },
];

// 순수 함수: 표마다 지금 있는 칸 이름을 받아 덧붙일 문장을 만든다(표가 없으면 건너뜀)
export function planAddColumns(existing: Record<string, string[]>): string[] {
  return ADDED_COLUMNS.filter((c) => existing[c.table] && !existing[c.table].includes(c.column)).map(
    (c) => `ALTER TABLE "${c.table}" ADD COLUMN "${c.column}" ${c.type}`
  );
}

// 순수 함수: 이미 있는 DB에 없는 표만 골라, 그 표를 만드는 문장과 그 표의 색인 문장을 돌려준다.
// (기존 표의 색인은 건드리지 않는다: 이미 있는 표는 사람이 정한 순서로만 바꾼다)
export function planMissingTables(existingTables: string[], statements: string[]): string[] {
  const have = new Set(existingTables);
  return statements.filter((s) => {
    const t = s.match(/^CREATE TABLE IF NOT EXISTS "([^"]+)"/)?.[1] ?? s.match(/^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS "[^"]+" ON "([^"]+)"/)?.[1];
    return !!t && !have.has(t);
  });
}

async function addMissingColumns() {
  const existing: Record<string, string[]> = {};
  // 표마다 칸 목록을 동시에 묻는다(서버가 새로 켜질 때 기다리는 시간을 줄임)
  const tables = [...new Set(ADDED_COLUMNS.map((c) => c.table))];
  const infos = await Promise.all(
    tables.map((table) => prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("${table}")`))
  );
  tables.forEach((table, i) => {
    if (infos[i].length) existing[table] = infos[i].map((c) => c.name);
  });
  for (const s of planAddColumns(existing)) {
    console.log(`DB에 새 칸을 덧붙입니다: ${s}`);
    try {
      await prisma.$executeRawUnsafe(s);
    } catch (e) {
      // 서버 여러 대가 동시에 켜지면 다른 쪽이 먼저 덧붙였을 수 있다 → 이미 있으면 괜찮다
      if (!/duplicate column name/i.test(String(e))) throw e;
    }
  }
}

let done: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  if (!done) {
    done = (async () => {
      const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
      );
      const plan = planBootstrap(rows.map((r) => r.name));
      if (plan === "refuse") {
        throw new Error("영어 앱 DB에 연결된 것 같습니다(Question/Passage 표가 있음). TURSO_DATABASE_URL을 확인하세요.");
      }
      if (plan === "ready") {
        for (const s of planMissingTables(rows.map((r) => r.name), INIT_STATEMENTS)) {
          console.log(`DB에 새 표를 만듭니다: ${s.split("(")[0].trim()}`);
          await prisma.$executeRawUnsafe(s);
        }
        return addMissingColumns();
      }
      console.log(`빈 DB를 발견해 표를 만듭니다(${INIT_STATEMENTS.length}개 문장)`);
      for (const s of INIT_STATEMENTS) await prisma.$executeRawUnsafe(s);
    })().catch((e) => {
      done = null; // 실패하면 다음 요청 때 다시 시도
      throw e;
    });
  }
  return done;
}
