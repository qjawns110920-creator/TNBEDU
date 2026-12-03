// 수학 문제 그림 저장소: 그림을 저장·읽기·지우는 곳을 한 군데로 모은다.
// - 파일 저장소(R2)가 설정돼 있으면 그림 파일은 R2에, 표(MathImage)에는 파일 이름(storageKey)만 남긴다.
// - R2가 없으면 로컬 개발에서만 DB에 그림 바이트를 넣는다. 운영에서는 저장을 거부한다(DB 용량·비용 때문).
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { deleteObjects, getObjectBytes, isR2Configured, presignGet, putObject } from "@/lib/r2";

export type ImageStorageMode = "r2" | "db" | "unavailable";

// 어디에 저장할지 정한다(순수 함수: 테스트용)
export function imageStorageMode(r2Configured: boolean, isProduction: boolean): ImageStorageMode {
  if (r2Configured) return "r2";
  return isProduction ? "unavailable" : "db";
}

function currentMode(): ImageStorageMode {
  return imageStorageMode(isR2Configured(), process.env.NODE_ENV === "production");
}

export const STORAGE_UNAVAILABLE_MESSAGE = "그림 저장소(R2)가 설정되지 않아 그림을 저장할 수 없어요. 관리자에게 알려 주세요.";

export function imageKey(id: string, mime: string): string {
  const ext = mime === "image/png" ? "png" : mime === "image/svg+xml" ? "svg" : "jpg";
  return `math-images/${id}.${ext}`;
}

// 저장할 그림(이미 검사를 마친 것)
export interface StoredImageInput {
  data: Uint8Array<ArrayBuffer>;
  mime: string;
  width: number | null;
  height: number | null;
}

type Db = Pick<typeof prisma, "mathImage">;

// 저장할 수 있는지 미리 확인한다. 문제를 만들기 전에 불러 "그림 없이 문제만 저장"되는 일을 막는다.
export function assertImageStorage(): void {
  if (currentMode() === "unavailable") throw new Error(STORAGE_UNAVAILABLE_MESSAGE);
}

// 그림 한 장을 저장하고 MathImage id를 돌려준다. db에 트랜잭션을 넘기면 그 안에서 표를 만든다.
// R2에 먼저 올리고 표를 만든다: 표만 있고 파일이 없는 그림은 생기지 않는다(반대로 표 만들기가
// 실패하면 R2에 쓰이지 않는 파일이 남을 수 있지만, 화면에는 영향이 없다).
export async function storeMathImage(img: StoredImageInput, db: Db = prisma): Promise<string> {
  const mode = currentMode();
  if (mode === "unavailable") throw new Error(STORAGE_UNAVAILABLE_MESSAGE);
  if (mode === "db") {
    const row = await db.mathImage.create({
      data: { mime: img.mime, data: img.data, width: img.width, height: img.height },
      select: { id: true },
    });
    return row.id;
  }
  const id = randomUUID().replace(/-/g, "");
  const key = imageKey(id, img.mime);
  await putObject(key, img.data, img.mime);
  await db.mathImage.create({
    data: { id, mime: img.mime, storageKey: key, width: img.width, height: img.height },
  });
  return id;
}

// 그림 바이트를 읽는다(관리자 화면 표시용). 없으면 null
export async function readMathImage(id: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const img = await prisma.mathImage.findUnique({ where: { id }, select: { mime: true, data: true, storageKey: true } });
  if (!img) return null;
  if (img.storageKey) return { mime: img.mime, bytes: await getObjectBytes(img.storageKey) };
  return img.data ? { mime: img.mime, bytes: img.data } : null;
}

// 학생 앱에 보낼 그림 주소. R2 그림은 1시간짜리 임시 주소, DB 그림은 data URL(응답 크기 제한 안에서만).
export async function studentImageUrls(ids: string[], maxInlineBytes = 3_000_000): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const rows = await prisma.mathImage.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, mime: true, data: true, storageKey: true },
  });
  let used = 0;
  for (const r of rows) {
    if (r.storageKey) {
      out.set(r.id, await presignGet(r.storageKey, 3600));
    } else if (r.data && used + r.data.length <= maxInlineBytes) {
      used += r.data.length;
      out.set(r.id, `data:${r.mime};base64,${Buffer.from(r.data).toString("base64")}`);
    }
  }
  return out;
}

// 그림 여러 장을 지운다(표 + R2 파일). 표를 먼저 지우고 파일은 나중에 지운다:
// 파일 지우기가 실패해도 화면에서 깨진 그림이 보이지 않게.
export async function deleteMathImages(ids: string[]): Promise<void> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return;
  const rows = await prisma.mathImage.findMany({ where: { id: { in: unique } }, select: { storageKey: true } });
  await prisma.mathImage.deleteMany({ where: { id: { in: unique } } });
  const keys = rows.map((r) => r.storageKey).filter((k): k is string => !!k);
  if (keys.length > 0 && isR2Configured()) {
    try {
      await deleteObjects(keys);
    } catch (e) {
      console.error("R2 그림 파일 삭제 실패(표는 지웠음):", e);
    }
  }
}
