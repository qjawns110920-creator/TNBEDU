// 전체 DB 백업: 모든 표를 JSON 한 덩어리로. 관리자 내려받기와 매일 자동 백업이 같이 쓴다.
// 비밀번호 해시·학생 정보가 들어 있으므로 보관에 주의.
import { prisma } from "@/lib/db";

// JSON으로 안전하게: BigInt → 숫자(범위 밖이면 문자열), 바이너리 → base64
function replacer(_key: string, value: unknown) {
  if (typeof value === "bigint") {
    return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  }
  if (value instanceof Uint8Array) return { base64: Buffer.from(value).toString("base64") };
  return value;
}

// 표 단위로 조각을 차례로 돌려준다(큰 DB도 한꺼번에 메모리에 올리지 않게)
export async function* backupChunks(exportedAt = new Date().toISOString()): AsyncGenerator<string> {
  const tables = await prisma.$queryRawUnsafe<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma_%' AND name NOT LIKE 'libsql_%' ORDER BY name"
  );
  yield `{"exportedAt":${JSON.stringify(exportedAt)},"tableCount":${tables.length},"tables":{`;
  for (let i = 0; i < tables.length; i++) {
    const name = tables[i].name;
    // 테이블 이름은 sqlite_master에서 온 값만 쓰고, 큰따옴표를 이스케이프해 식별자로 감싼다
    const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT * FROM "${name.replaceAll('"', '""')}"`);
    yield `${i > 0 ? "," : ""}${JSON.stringify(name)}:${JSON.stringify(rows, replacer)}`;
  }
  yield "}}";
}

// 백업 파일 이름에 쓰는 날짜(한국 시간 기준 YYYYMMDD)
export function backupDateKey(d: Date): string {
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10).replace(/-/g, "");
}
