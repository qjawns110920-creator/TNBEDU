#!/usr/bin/env node
// 운영 DB 첫 준비용 SQL을 schema.prisma에서 만든다. DB 구조(schema.prisma)를 바꾸면 다시 실행한다.
//   npm run gen:init-sql
// 만드는 파일 두 개(내용이 같아야 한다 — tests/init-schema.test.ts가 확인):
//   prisma/init-production.sql           사람이 읽고 직접 실행할 수도 있는 SQL
//   src/lib/init-schema.generated.ts     앱이 빈 DB를 처음 만났을 때 실행하는 문장 목록(db-bootstrap.ts)
// 모든 문장에 IF NOT EXISTS를 붙여 두 번 실행해도 안전하게 한다. 지우는 문장은 만들지 않는다.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const raw = execFileSync(
  "npx",
  ["prisma", "migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"],
  // Windows에서는 npx가 npx.cmd라 셸을 거쳐야 찾는다
  { cwd: root, encoding: "utf8", shell: process.platform === "win32" }
);
const sql = raw
  .replace(/CREATE TABLE /g, "CREATE TABLE IF NOT EXISTS ")
  .replace(/CREATE UNIQUE INDEX /g, "CREATE UNIQUE INDEX IF NOT EXISTS ")
  .replace(/CREATE INDEX /g, "CREATE INDEX IF NOT EXISTS ");
if (/^\s*(DROP|DELETE|ALTER)\b/im.test(sql)) throw new Error("지우거나 바꾸는 문장이 있어 멈춥니다");

const header =
  "-- TNBMath 운영 DB 첫 준비용 SQL (빈 DB에 한 번 실행. 앱이 첫 로그인 때 자동으로도 실행한다)\n" +
  "-- 만든 방법: npm run gen:init-sql (prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script)\n" +
  "-- IF NOT EXISTS를 붙여 두 번 실행해도 안전하다. 데이터를 지우는 문장은 없다.\n\n";
writeFileSync(path.join(root, "prisma/init-production.sql"), header + sql);

const statements = sql
  .split("\n")
  .filter((l) => !l.trim().startsWith("--"))
  .join("\n")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);
const ts =
  "// 자동 생성 파일 — 직접 고치지 말고 `npm run gen:init-sql`로 다시 만든다(scripts/gen-init-sql.mjs).\n" +
  "// 빈 운영 DB에 표·색인을 만드는 문장들(IF NOT EXISTS라 다시 실행해도 안전).\n" +
  `export const INIT_STATEMENTS: string[] = ${JSON.stringify(statements, null, 2)};\n`;
writeFileSync(path.join(root, "src/lib/init-schema.generated.ts"), ts);
console.log(`✔ 문장 ${statements.length}개를 만들었습니다`);
