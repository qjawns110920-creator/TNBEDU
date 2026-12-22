import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

vi.mock("@/lib/db", () => ({ prisma: {} }));
import { INIT_STATEMENTS } from "@/lib/init-schema.generated";
import { ADDED_COLUMNS, planAddColumns, planBootstrap, planMissingTables } from "@/lib/db-bootstrap";

const root = path.resolve(__dirname, "..");
const sqlFile = readFileSync(path.join(root, "prisma/init-production.sql"), "utf8");
const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");

describe("운영 DB 첫 준비 문장", () => {
  it("앱 안의 문장과 prisma/init-production.sql이 같다", () => {
    const fromFile = sqlFile
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    expect(INIT_STATEMENTS).toEqual(fromFile);
  });

  it("schema.prisma의 모든 표를 만든다(구조를 바꾸면 npm run gen:init-sql)", () => {
    const models = [...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]).sort();
    const tables = INIT_STATEMENTS.map((s) => s.match(/^CREATE TABLE IF NOT EXISTS "(\w+)"/)?.[1])
      .filter((x): x is string => !!x)
      .sort();
    expect(tables).toEqual(models);
  });

  it("만들기만 하고, 지우거나 바꾸는 문장은 없다", () => {
    for (const s of INIT_STATEMENTS) expect(s).toMatch(/^CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS /);
  });
});

describe("빈 DB 자동 준비 판단", () => {
  it("표가 없으면 만든다", () => expect(planBootstrap([])).toBe("create"));
  it("이미 준비된 DB는 건드리지 않는다", () => expect(planBootstrap(["User", "Class"])).toBe("ready"));
  it("영어 앱 DB면 멈춘다", () => {
    expect(planBootstrap(["Question", "User"])).toBe("refuse");
    expect(planBootstrap(["Passage"])).toBe("refuse");
  });
});

describe("이미 있는 DB에 새 칸 덧붙이기", () => {
  it("없는 칸만 ADD COLUMN으로 덧붙인다", () => {
    expect(planAddColumns({ MathProblem: ["id", "figureImageId"] })).toEqual([
      'ALTER TABLE "MathProblem" ADD COLUMN "figureRedrawImageId" TEXT',
      'ALTER TABLE "MathProblem" ADD COLUMN "useFigureRedraw" BOOLEAN NOT NULL DEFAULT false',
      'ALTER TABLE "MathProblem" ADD COLUMN "variantOfId" TEXT',
      'ALTER TABLE "MathProblem" ADD COLUMN "variantKind" TEXT',
      'ALTER TABLE "MathProblem" ADD COLUMN "variantCheck" TEXT',
      'ALTER TABLE "MathProblem" ADD COLUMN "answerSource" TEXT',
      'ALTER TABLE "MathProblem" ADD COLUMN "figureSpec" TEXT',
      'ALTER TABLE "MathProblem" ADD COLUMN "label" TEXT',
      'ALTER TABLE "MathProblem" ADD COLUMN "lectureVideoId" TEXT',
    ]);
  });
  it("이미 있으면 아무것도 안 한다(두 번 실행해도 안전)", () => {
    expect(planAddColumns({ MathProblem: ["id", "figureRedrawImageId", "useFigureRedraw", "variantOfId", "variantKind", "variantCheck", "answerSource", "figureSpec", "label", "lectureVideoId"] })).toEqual([]);
    expect(planAddColumns({ WorksheetItem: ["id", "clinicOf", "page", "section", "label"] })).toEqual([]);
    expect(planAddColumns({ WorksheetItem: ["id", "page", "section", "label"] })).toEqual(['ALTER TABLE "WorksheetItem" ADD COLUMN "clinicOf" TEXT']);
  });
  it("학습지 표: 분류·만든 사람·휴지통 칸을 덧붙인다", () => {
    expect(planAddColumns({ Worksheet: ["id", "isPlacement"] })).toEqual([
      'ALTER TABLE "Worksheet" ADD COLUMN "category" TEXT',
      'ALTER TABLE "Worksheet" ADD COLUMN "createdById" TEXT',
      'ALTER TABLE "Worksheet" ADD COLUMN "deletedAt" DATETIME',
      'ALTER TABLE "Worksheet" ADD COLUMN "isBook" BOOLEAN NOT NULL DEFAULT false',
    ]);
  });
  it("교재: 학습지·숙제의 교재 표시와 문항의 쪽·단원·이름 칸을 덧붙인다", () => {
    expect(planAddColumns({ Assignment: ["id"], WorksheetItem: ["id", "clinicOf"] })).toEqual([
      'ALTER TABLE "Assignment" ADD COLUMN "isBook" BOOLEAN NOT NULL DEFAULT false',
      'ALTER TABLE "WorksheetItem" ADD COLUMN "page" INTEGER',
      'ALTER TABLE "WorksheetItem" ADD COLUMN "section" TEXT',
      'ALTER TABLE "WorksheetItem" ADD COLUMN "label" TEXT',
    ]);
  });
  it("해설강의: 문제의 영상 칸과 영상의 용도 칸을 덧붙인다", () => {
    expect(planAddColumns({ Video: ["id", "url"] })).toEqual(['ALTER TABLE "Video" ADD COLUMN "purpose" TEXT']);
  });
  it("표가 없으면 건너뛴다", () => expect(planAddColumns({})).toEqual([]));
  it("목록의 칸은 schema에서 만든 첫 준비 문장과 모양이 같다", () => {
    for (const c of ADDED_COLUMNS) {
      const create = INIT_STATEMENTS.find((s) => s.startsWith(`CREATE TABLE IF NOT EXISTS "${c.table}"`))!;
      expect(create).toContain(`"${c.column}" ${c.type}`);
      expect(c.type).toMatch(/^(?!.*NOT NULL)|DEFAULT/); // NOT NULL이면 DEFAULT가 꼭 있어야 한다
    }
  });
});

describe("이미 있는 DB에 새 표 만들기", () => {
  it("없는 표와 그 표의 색인만 만든다", () => {
    const have = INIT_STATEMENTS.map((s) => s.match(/^CREATE TABLE IF NOT EXISTS "([^"]+)"/)?.[1]).filter(
      (t): t is string => !!t && !t.startsWith("Placement")
    );
    const plan = planMissingTables(have, INIT_STATEMENTS);
    expect(plan.some((s) => s.startsWith('CREATE TABLE IF NOT EXISTS "PlacementTest"'))).toBe(true);
    expect(plan.some((s) => s.startsWith('CREATE TABLE IF NOT EXISTS "PlacementAnswer"'))).toBe(true);
    expect(plan.every((s) => /"Placement(Test|Answer)"/.test(s))).toBe(true);
    expect(plan.some((s) => s.includes("INDEX"))).toBe(true);
    // 표는 색인보다 먼저
    const firstIndex = plan.findIndex((s) => s.includes("INDEX"));
    expect(plan.slice(firstIndex).some((s) => s.startsWith("CREATE TABLE"))).toBe(false);
  });
  it("모두 있으면 아무것도 안 한다", () => {
    const all = INIT_STATEMENTS.map((s) => s.match(/^CREATE TABLE IF NOT EXISTS "([^"]+)"/)?.[1]).filter((t): t is string => !!t);
    expect(planMissingTables(all, INIT_STATEMENTS)).toEqual([]);
  });
  it("지우거나 바꾸는 문장은 없다", () => {
    expect(planMissingTables([], INIT_STATEMENTS).every((s) => s.startsWith("CREATE "))).toBe(true);
  });
});
