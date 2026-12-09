// AI 사용량 → 금액 계산(관리자 'AI 사용량' 화면). 단가는 Anthropic 공개 가격(100만 토큰당 달러).
export type AiKind = "generate" | "verify" | "grade" | "answerKey" | "mathExtract" | "passageExtract" | "vocabExtract" | "figureRedraw" | "variant" | "autoType" | "autoAnswer" | "photoAnswer";

export const AI_KIND_LABEL: Record<AiKind, string> = {
  generate: "문제 만들기",
  verify: "문제 검수(풀어 보기)",
  grade: "서술형 채점",
  answerKey: "정답지 읽기",
  mathExtract: "수학 문제 인식",
  passageExtract: "지문 PDF 읽기",
  vocabExtract: "단어장 PDF 읽기",
  figureRedraw: "그림 새로 그리기",
  variant: "AI 변형 문제 만들기",
  autoType: "유형 붙이기",
  autoAnswer: "정답 풀기",
  photoAnswer: "학생 답 사진 읽기",
};

interface Price {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

const PRICES: Record<string, Price> = {
  "claude-sonnet-4-6": { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
};
// 모르는 모델이면 Sonnet 단가로 어림한다(과소 계산 방지)
const FALLBACK = PRICES["claude-sonnet-4-6"];

// 원화 표시는 어림값
export const KRW_PER_USD = 1400;

export interface UsageRow {
  kind: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
}

export function costUsd(r: UsageRow): number {
  // 응답의 모델 이름에 날짜가 붙어 와도(claude-sonnet-5-5-2026…) 단가를 찾게 앞부분으로 맞춘다
  const p = PRICES[r.model] ?? Object.entries(PRICES).find(([k]) => r.model.startsWith(k))?.[1] ?? FALLBACK;
  return (
    (r.inputTokens * p.input +
      r.outputTokens * p.output +
      r.cacheWriteTokens * p.cacheWrite +
      r.cacheReadTokens * p.cacheRead) /
    1_000_000
  );
}

export interface KindSummary {
  kind: string;
  label: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  usd: number;
}

export function summarize(rows: UsageRow[]): { byKind: KindSummary[]; calls: number; usd: number } {
  const map = new Map<string, KindSummary>();
  for (const r of rows) {
    const s =
      map.get(r.kind) ??
      {
        kind: r.kind,
        label: AI_KIND_LABEL[r.kind as AiKind] ?? r.kind,
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        usd: 0,
      };
    s.calls += 1;
    s.inputTokens += r.inputTokens + r.cacheWriteTokens + r.cacheReadTokens;
    s.outputTokens += r.outputTokens;
    s.usd += costUsd(r);
    map.set(r.kind, s);
  }
  const byKind = [...map.values()].sort((a, b) => b.usd - a.usd);
  return {
    byKind,
    calls: byKind.reduce((n, s) => n + s.calls, 0),
    usd: byKind.reduce((n, s) => n + s.usd, 0),
  };
}
