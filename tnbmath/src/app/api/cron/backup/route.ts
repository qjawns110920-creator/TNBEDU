import { NextRequest, NextResponse } from "next/server";
import { gzipSync } from "node:zlib";
import { backupChunks, backupDateKey } from "@/lib/backup";
import { isR2Configured, putObject } from "@/lib/r2";
import { purgeExpiredPlacementPii } from "@/lib/placement-store";
import { purgeExpiredTrash } from "@/lib/worksheet-list";

// 매일 자동 백업(로드맵 제안 10): 전체 DB를 JSON으로 묶어 압축한 뒤 R2의 backups/ 폴더에 저장한다.
// Vercel Cron이 매일 한국 시간 새벽 3시에 부른다(vercel.json). CRON_SECRET로 보호(미설정 시 비활성).
// 오래된 백업 지우기는 R2 버킷의 수명 주기 규칙(예: 30일 뒤 삭제)으로 한다(OPERATIONS.md).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET 미설정으로 비활성화됨" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }
  if (!isR2Configured()) return NextResponse.json({ error: "R2가 설정되지 않아 백업을 저장할 수 없어요" }, { status: 503 });

  const now = new Date();
  const parts: string[] = [];
  for await (const chunk of backupChunks(now.toISOString())) parts.push(chunk);
  const json = Buffer.from(parts.join(""), "utf8");
  const gz = gzipSync(json);
  const key = `backups/tnbmath-${backupDateKey(now)}.json.gz`;
  await putObject(key, new Uint8Array(gz), "application/gzip");

  // 입학테스트 미등록 응시자 개인정보 정리(보관 6개월). 실패해도 백업 결과는 그대로 알린다
  let placementPiiPurged: number | string = 0;
  try {
    placementPiiPurged = await purgeExpiredPlacementPii(now);
    if (placementPiiPurged > 0) console.log(`입학테스트 응시자 개인정보 ${placementPiiPurged}건을 지웠습니다(보관 기간 지남)`);
  } catch (e) {
    console.error("입학테스트 개인정보 정리 실패:", e);
    placementPiiPurged = "실패";
  }
  // 휴지통에 30일 넘게 있던 학습지 완전히 지우기(백업을 먼저 했으니 오늘 백업에는 남아 있다)
  let trashPurged: number | string = 0;
  try {
    trashPurged = await purgeExpiredTrash(now);
    if (trashPurged > 0) console.log(`휴지통 학습지 ${trashPurged}개를 완전히 지웠습니다(30일 지남)`);
  } catch (e) {
    console.error("휴지통 정리 실패:", e);
    trashPurged = "실패";
  }
  return NextResponse.json({ ok: true, key, bytes: gz.length, rawBytes: json.length, placementPiiPurged, trashPurged });
}
