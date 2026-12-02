import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Cloudflare R2 (S3 호환). 자격증명은 env로 주입.
let client: S3Client | null = null;

export function isR2Configured(): boolean {
  return !!(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET
  );
}

function getClient(): S3Client {
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return client;
}

// 업로드용 presigned PUT URL (교사가 브라우저에서 R2로 직접 업로드)
export async function presignPut(
  key: string,
  contentType: string,
  expiresSec = 600
): Promise<string> {
  return getSignedUrl(
    getClient(),
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET!,
      Key: key,
      ContentType: contentType,
    }),
    { expiresIn: expiresSec }
  );
}

// 재생용 presigned GET URL (만료). 학생 시청 시마다 발급.
export async function presignGet(key: string, expiresSec = 3600): Promise<string> {
  return getSignedUrl(
    getClient(),
    new GetObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key }),
    { expiresIn: expiresSec }
  );
}

// 서버에서 파일을 바로 올린다(수학 문제 그림처럼 이미 서버에 받은 작은 파일)
export async function putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
  await getClient().send(
    new PutObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key, Body: body, ContentType: contentType })
  );
}

// 서버에서 파일 내용을 읽는다
export async function getObjectBytes(key: string): Promise<Uint8Array> {
  const res = await getClient().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key }));
  if (!res.Body) throw new Error(`R2 파일이 비어 있습니다: ${key}`);
  return res.Body.transformToByteArray();
}

// 여러 파일을 지운다(한 번에 최대 1000개)
export async function deleteObjects(keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    await getClient().send(
      new DeleteObjectsCommand({ Bucket: process.env.R2_BUCKET!, Delete: { Objects: chunk.map((Key) => ({ Key })) } })
    );
  }
}
