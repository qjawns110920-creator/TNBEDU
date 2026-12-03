// 서버가 켜질 때 한 번 실행된다(Next.js instrumentation). 요청을 받기 전에 DB에 새 칸이 있는지 확인·덧붙인다.
// 실패해도 서버는 켜지게 두고(로그만 남김), 로그인 때 ensureSchema()가 다시 시도한다.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensureSchema } = await import("@/lib/db-bootstrap");
    await ensureSchema();
  } catch (e) {
    console.error("DB 준비 확인 실패(로그인 때 다시 시도):", e);
  }
}
