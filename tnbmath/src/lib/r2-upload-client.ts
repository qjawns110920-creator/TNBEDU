// 브라우저 → R2 직접 올리기. 실패 이유를 원장님이 알아볼 수 있는 말로 바꾼다.
// 가장 흔한 실패: R2 버킷에 CORS(이 사이트에서 올려도 된다는 허락)가 없어 브라우저가 막는 경우.
// 이때 fetch는 응답 없이 "Failed to fetch"(TypeError)로 끝난다.
export const R2_CORS_HINT =
  "영상 저장소(Cloudflare R2)가 이 사이트에서 파일 올리기를 막았어요. Cloudflare → R2 → 버킷 → Settings → CORS Policy에 이 사이트 주소를 허락해 주세요 (사용 설명서 '영상 파일 올리기 준비' 참고).";

export async function putToR2(uploadUrl: string, file: Blob, contentType: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: file });
  } catch {
    throw new Error(R2_CORS_HINT);
  }
  if (res.status === 403) throw new Error("영상 저장소가 올리기를 거절했어요(403). R2 열쇠(R2_ACCESS_KEY_ID 등)의 권한이 '읽기·쓰기'인지 확인해 주세요.");
  if (!res.ok) throw new Error(`영상 저장소에 올리지 못했어요(${res.status}). 잠시 뒤 다시 해 주세요.`);
}
