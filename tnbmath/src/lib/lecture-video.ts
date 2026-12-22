// 문제 해설강의(영상) — 순수 함수만. DB를 쓰는 부분은 lecture-video-server.ts
//
// 영상을 넣는 방법 세 가지:
//   ① 유튜브 링크(일부 공개 권장)   ② 앱에서 mp4 파일 올리기(R2 key)   ③ 이미 올린 영상 고르기(videoId)
// 학생에게는 그 문제를 받아서 답을 낸 뒤(제출·채점 뒤)에만 보인다.

export const LECTURE_PURPOSE = "lecture";

// 유튜브 주소에서 영상 id(11글자)를 꺼낸다. 유튜브 주소가 아니면 null
export function youtubeId(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^(www\.|m\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0] || null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
      id = m?.[1] ?? null;
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export type LectureInput =
  | { kind: "youtube"; url: string; youtubeId: string }
  | { kind: "r2"; key: string }
  | { kind: "existing"; videoId: string };

// 화면에서 받은 값을 확인한다. 셋 중 정확히 하나만 와야 한다
export function parseLectureInput(body: unknown): LectureInput | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const url = typeof b.url === "string" ? b.url.trim() : "";
  const key = typeof b.r2Key === "string" ? b.r2Key.trim() : "";
  const videoId = typeof b.videoId === "string" ? b.videoId.trim() : "";
  const given = [url, key, videoId].filter(Boolean).length;
  if (given === 0) return { error: "유튜브 링크를 붙여 넣거나, 파일을 올리거나, 올린 영상을 골라 주세요" };
  if (given > 1) return { error: "영상은 한 가지 방법으로만 넣어 주세요" };
  if (url) {
    const id = youtubeId(url);
    if (!id) return { error: "유튜브 영상 링크가 아니에요(예: https://youtu.be/…)" };
    return { kind: "youtube", url: `https://www.youtube.com/watch?v=${id}`, youtubeId: id };
  }
  if (key) {
    // upload-url이 만든 key만 받는다(다른 파일을 가리키지 못하게)
    if (!/^videos\/[A-Za-z0-9._-]+$/.test(key)) return { error: "올린 파일 정보가 이상해요. 다시 올려 주세요" };
    return { kind: "r2", key };
  }
  return { kind: "existing", videoId };
}

// 영상 제목이 비었을 때 문제 정보로 만든다. 예: "LOGIN 중학수학3-1 · 25쪽 대표 유형 009 예제"
export function defaultLectureTitle(p: { source: string | null; sourcePage: number | null; label: string | null; number: number | null }): string {
  const where = [p.sourcePage ? `${p.sourcePage}쪽` : "", p.label || (p.number ? `${p.number}번` : "")].filter(Boolean).join(" ");
  return ["해설강의", [p.source, where].filter(Boolean).join(" · ")].filter(Boolean).join(" · ").slice(0, 120);
}

// 학생 공개 규칙: 이 문항에 대해 그 학생이 낸 답(제출 또는 채점된 것)이 하나라도 있어야 한다.
// in_progress(아직 푸는 중)는 제외 — 풀기 전에 해설을 보지 못하게
export function studentMaySee(submissionStatuses: string[]): boolean {
  return submissionStatuses.some((s) => s !== "in_progress");
}

// 교재 쪽별 한꺼번에 붙이기: 줄마다 {problemId, url}. url이 비면 "빼기"
export type BulkRow = { problemId: string; url: string };
export function planBulk(rows: unknown): { attach: { problemId: string; url: string; youtubeId: string }[]; detach: string[] } | { error: string } {
  if (!Array.isArray(rows) || rows.length === 0) return { error: "바꿀 문제가 없어요" };
  if (rows.length > 300) return { error: "한 번에 300문제까지 저장할 수 있어요" };
  const attach: { problemId: string; url: string; youtubeId: string }[] = [];
  const detach: string[] = [];
  const seen = new Set<string>();
  for (const [i, r] of rows.entries()) {
    const problemId = typeof r?.problemId === "string" ? r.problemId : "";
    const url = typeof r?.url === "string" ? r.url.trim() : "";
    if (!problemId) return { error: `${i + 1}번째 줄: 문제 정보가 없어요` };
    if (seen.has(problemId)) continue;
    seen.add(problemId);
    if (!url) {
      detach.push(problemId);
      continue;
    }
    const id = youtubeId(url);
    if (!id) return { error: `${i + 1}번째 줄: 유튜브 영상 링크가 아니에요` };
    attach.push({ problemId, url: `https://www.youtube.com/watch?v=${id}`, youtubeId: id });
  }
  return { attach, detach };
}
