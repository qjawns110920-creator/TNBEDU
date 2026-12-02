import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

vi.mock("@/lib/db", () => ({ prisma: {} }));
import { INIT_STATEMENTS } from "@/lib/init-schema.generated";
import { planBootstrap } from "@/lib/db-bootstrap";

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
