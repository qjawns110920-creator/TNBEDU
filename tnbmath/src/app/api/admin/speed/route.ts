import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dbRegionFromUrl, judgeDbDistance, median, regionName } from "@/lib/speed-check";

// 관리자: 속도 점검. 서버 위치와 DB까지 왕복 시간을 잰다(데이터는 읽기만, 아무것도 바꾸지 않음).
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "관리자만 볼 수 있습니다." }, { status: 403 });
  }
  // 첫 번은 연결을 여는 시간이 섞이므로 빼고, 그다음 5번의 가운데 값을 쓴다
  await prisma.$queryRawUnsafe("SELECT 1");
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    await prisma.$queryRawUnsafe("SELECT 1");
    times.push(performance.now() - t);
  }
  const dbMs = Math.round(median(times));
  const serverRegion = process.env.VERCEL_REGION ?? null;
  const dbRegion = dbRegionFromUrl(process.env.TURSO_DATABASE_URL);
  return NextResponse.json({
    serverRegion,
    serverRegionName: serverRegion ? regionName(serverRegion) : "이 컴퓨터(개발용)",
    dbRegion,
    dbRegionName: dbRegion
      ? regionName(dbRegion)
      : process.env.TURSO_DATABASE_URL?.startsWith("file:")
        ? "이 컴퓨터 파일(개발용)"
        : null,
    dbMs,
    distance: judgeDbDistance(dbMs),
    samples: times.map((t) => Math.round(t)),
  });
}
