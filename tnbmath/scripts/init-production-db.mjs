#!/usr/bin/env node
// 새 운영 DB(Turso)를 처음 준비한다: prisma/init-production.sql을 실행해 표와 색인을 만든다.
// - 모든 문장이 IF NOT EXISTS라 두 번 실행해도 안전하다. 데이터를 지우거나 바꾸는 문장은 없다.
// - 영어 앱 DB(Question 표가 있는 DB)에 잘못 연결했으면 아무것도 하지 않고 멈춘다.
//
// 사용법 (tnbmath 폴더에서, 운영 DB 접속 정보를 환경 변수로):
//   TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... node scripts/init-production-db.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !url.startsWith("libsql://")) {
  console.error("✖ TURSO_DATABASE_URL(libsql://로 시작)이 필요합니다. 아무것도 하지 않았습니다.");
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const sql = readFileSync(path.resolve(here, "../prisma/init-production.sql"), "utf8");
const db = createClient({ url, authToken });

const tables = async () =>
  (await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).rows.map(
    (r) => String(r.name)
  );

const before = await tables();
if (before.includes("Question") || before.includes("Passage")) {
  console.error("✖ 영어 앱 DB로 보입니다(Question/Passage 표가 있음). 수학 앱용 새 DB 주소인지 확인하세요. 아무것도 하지 않았습니다.");
  process.exit(1);
}
console.log(`연결됨: ${url}\n지금 있는 표: ${before.length ? before.join(", ") : "(없음)"}`);

// 주석 줄을 빼고 ; 로 나눠 차례로 실행
const statements = sql
  .split("\n")
  .filter((l) => !l.trim().startsWith("--"))
  .join("\n")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);
for (const s of statements) await db.execute(s);

const after = await tables();
console.log(`✔ 준비 완료: 표 ${after.length}개 (${statements.length}개 문장 실행)`);
