// 속도 점검: 서버가 DB까지 한 번 다녀오는 데 걸린 시간으로 "DB가 서버와 얼마나 먼가"를 판단한다.
// (DB 주소·열쇠는 화면에 보이지 않는다. 주소 안의 지역 이름만 꺼내 보여 준다)

export type DbDistance = "same" | "near" | "far";

// 순수 함수: 왕복 시간(ms) → 거리 판단
// 같은 지역(같은 데이터센터 근처)은 보통 10ms 안쪽, 같은 대륙은 20~80ms, 다른 대륙은 120ms 이상.
export function judgeDbDistance(ms: number): DbDistance {
  if (ms < 15) return "same";
  if (ms < 90) return "near";
  return "far";
}

// 순수 함수: 여러 번 잰 값의 가운데 값(한 번 튀는 값에 흔들리지 않게)
export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// 순수 함수: DB 주소에서 지역 이름만 꺼낸다(예: ...aws-ap-northeast-1.turso.io → aws-ap-northeast-1).
// 지역이 주소에 없거나 로컬 파일이면 null. 주소 전체나 열쇠는 절대 돌려주지 않는다.
export function dbRegionFromUrl(url: string | undefined): string | null {
  if (!url || url.startsWith("file:")) return null;
  const host = url.replace(/^[a-z]+:\/\//i, "").split(/[/:?]/)[0];
  const m = host.match(/\.((?:aws|gcp|azure)-[a-z]+-[a-z]+-\d+)\./i);
  return m ? m[1].toLowerCase() : null;
}

// Vercel 서버 지역 코드 → 사람이 읽는 이름
const REGION_NAMES: Record<string, string> = {
  icn1: "서울",
  hnd1: "도쿄",
  kix1: "오사카",
  sin1: "싱가포르",
  hkg1: "홍콩",
  syd1: "시드니",
  bom1: "뭄바이",
  iad1: "미국 동부(워싱턴)",
  cle1: "미국 동부(클리블랜드)",
  pdx1: "미국 서부(오리건)",
  sfo1: "미국 서부(샌프란시스코)",
  fra1: "독일 프랑크푸르트",
  "ap-northeast-2": "서울",
  "ap-northeast-1": "도쿄",
  "ap-northeast-3": "오사카",
  "ap-southeast-1": "싱가포르",
  "us-east-1": "미국 동부(버지니아)",
  "us-east-2": "미국 동부(오하이오)",
  "us-west-2": "미국 서부(오리건)",
  "eu-west-1": "아일랜드",
  "eu-central-1": "독일 프랑크푸르트",
};

export function regionName(code: string | null | undefined): string {
  if (!code) return "알 수 없음";
  const key = code.replace(/^(aws|gcp|azure)-/, "");
  return REGION_NAMES[key] ?? REGION_NAMES[code] ?? code;
}
