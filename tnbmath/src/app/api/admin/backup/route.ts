import { backupChunks } from "@/lib/backup";
import { getCurrentUser } from "@/lib/auth";

// 전체 DB 백업(관리자 전용) — 모든 테이블을 JSON 한 파일로 내려받는다.
// 표 단위로 스트리밍해 Vercel 응답 크기 제한(일반 응답 약 4.5MB)에 걸리지 않게 한다.
// 비밀번호 해시·학생 정보가 들어 있으므로 파일 보관에 주의.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "권한 없음" }, { status: 403 });
  }

  const exportedAt = new Date().toISOString();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of backupChunks(exportedAt)) controller.enqueue(encoder.encode(chunk));
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
  });

  const stamp = exportedAt.slice(0, 16).replace(/[-:T]/g, "");
  return new Response(stream, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="tnbmath-backup-${stamp}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
