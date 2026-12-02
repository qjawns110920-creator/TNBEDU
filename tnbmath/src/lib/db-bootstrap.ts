// 빈 운영 DB 자동 준비: 첫 로그인 때 표가 하나도 없으면 표·색인을 만든다.
// - 표가 이미 있으면 아무것도 하지 않는다(구조 변경은 인수인계서 4장 순서대로 사람이 한다).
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
      if (plan === "ready") return;
      console.log(`빈 DB를 발견해 표를 만듭니다(${INIT_STATEMENTS.length}개 문장)`);
      for (const s of INIT_STATEMENTS) await prisma.$executeRawUnsafe(s);
    })().catch((e) => {
      done = null; // 실패하면 다음 요청 때 다시 시도
      throw e;
    });
  }
  return done;
}
