import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/db";
import type { AiKind } from "@/lib/ai-cost";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// 사용하는 AI 모델. 모델을 바꿀 때는 여기 한 곳만 고친다(비용은 'AI 사용량' 화면에서 비교).
export const AI_MODEL = "claude-sonnet-4-6";

// 호출마다 토큰 수를 남긴다(관리자 'AI 사용량' 화면). 기록 실패가 본 작업을 막지 않게 한다.
async function logUsage(kind: AiKind, message: Anthropic.Message) {
  try {
    const u = message.usage;
    await prisma.aiUsage.create({
      data: {
        kind,
        model: message.model,
        inputTokens: u.input_tokens,
        outputTokens: u.output_tokens,
        cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
        cacheReadTokens: u.cache_read_input_tokens ?? 0,
      },
    });
  } catch (e) {
    console.error("AI 사용량 기록 실패:", e);
  }
}

// 모델에게 JSON 답을 받아 읽는다. 지문·수식 속 따옴표 때문에 가끔 JSON 형식이 깨지므로
// 읽지 못하면 같은 요청을 다시 보낸다(최대 3번). 3번 모두 실패하면 마지막 이유로 오류를 낸다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function askJson<T = any>(
  kind: AiKind,
  params: Anthropic.MessageCreateParamsNonStreaming,
  noJsonMessage: string,
  attempts = 3
): Promise<T> {
  let lastError = noJsonMessage;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const message = await client.messages.create(params);
    await logUsage(kind, message);
    const block = message.content.find((b) => b.type === "text");
    const text = block?.type === "text" ? block.text : "";
    const m = text.match(/```json\s*([\s\S]*?)```/) || text.match(/\{[\s\S]*\}/);
    if (!m) {
      lastError = noJsonMessage;
      continue;
    }
    try {
      return JSON.parse(m[1] || m[0]) as T;
    } catch (e) {
      lastError = `AI 결과 형식 오류(${attempt}번 시도): ${e instanceof Error ? e.message : e}`;
    }
  }
  throw new Error(lastError);
}

// 정답지(이미지/PDF)를 읽어 문항별 정답을 자동 추출한다.
export async function recognizeAnswerKey(input: {
  base64: string;
  mediaType: string; // image/png|jpeg|webp|gif 또는 application/pdf
  expectedCount?: number;
}): Promise<{ items: { number: number; answer: string; objective: boolean }[] }> {
  const { base64, mediaType, expectedCount } = input;
  const isPdf = mediaType === "application/pdf";

  const mediaBlock = isPdf
    ? {
        type: "document" as const,
        source: {
          type: "base64" as const,
          media_type: "application/pdf" as const,
          data: base64,
        },
      }
    : {
        type: "image" as const,
        source: {
          type: "base64" as const,
          media_type: mediaType as
            | "image/png"
            | "image/jpeg"
            | "image/webp"
            | "image/gif",
          data: base64,
        },
      };

  const instruction = `이 정답지를 읽고 각 문항의 번호와 정답을 추출하세요.
- 객관식 정답은 반드시 ①②③④⑤ 원문자로 표기하세요(1→①, 2→②, 3→③, 4→④, 5→⑤). 이 경우 objective=true.
- 주관식(단답형) 정답은 숫자나 텍스트를 그대로 적고 objective=false.
${expectedCount ? `- 정답지에는 총 ${expectedCount}문항이 있습니다.` : ""}
- 배점/점수 표기는 무시하고 "정답"만 추출하세요.
- 번호 순서대로 빠짐없이 정리하세요.
반드시 아래 JSON 형식만 출력하세요(다른 텍스트 금지):
{"items":[{"number":1,"answer":"③","objective":true},{"number":2,"answer":"42","objective":false}]}`;

  const parsed = await askJson(
    "answerKey",
    {
      model: AI_MODEL,
      max_tokens: 4096,
      messages: [{ role: "user", content: [mediaBlock, { type: "text", text: instruction }] }],
    },
    "정답 인식 결과를 파싱할 수 없습니다."
  );
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const items = rawItems.map(
    (it: { number?: number; answer?: string; objective?: boolean }, i: number) => ({
      number: typeof it.number === "number" ? it.number : i + 1,
      answer: String(it.answer ?? "").trim(),
      objective: it.objective !== false,
    })
  );
  return { items };
}

// 수학 문제 이미지/PDF를 읽어 개별 문항으로 분리하고 LaTeX·정답·메타를 추출한다.
export interface ExtractedMathProblem {
  number?: number;
  problemLatex: string;
  answer?: string;
  answerLatex?: string;
  solution?: string;
  unit?: string;
  difficulty?: string;
  // 쪽 이미지 안 위치(0~1 비율, [x0, y0, x1, y1]) — 브라우저가 이 영역을 잘라 저장
  box?: [number, number, number, number];
  figureBox?: [number, number, number, number];
}

// 모델이 준 0~1000 좌표를 0~1 비율로. 형식이 틀리면 버린다.
export function parseBox(v: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === "number" && Number.isFinite(n))) {
    return undefined;
  }
  const [x0, y0, x1, y1] = (v as number[]).map((n) => Math.min(1000, Math.max(0, n)) / 1000);
  if (x1 - x0 < 0.02 || y1 - y0 < 0.01) return undefined;
  return [x0, y0, x1, y1];
}

export async function extractMathProblems(input: {
  base64: string;
  mediaType: string;
  hint?: { source?: string; grade?: string };
}): Promise<{ problems: ExtractedMathProblem[] }> {
  const { base64, mediaType, hint } = input;
  const isPdf = mediaType === "application/pdf";
  const mediaBlock = isPdf
    ? {
        type: "document" as const,
        source: { type: "base64" as const, media_type: "application/pdf" as const, data: base64 },
      }
    : {
        type: "image" as const,
        source: {
          type: "base64" as const,
          media_type: mediaType as "image/png" | "image/jpeg" | "image/webp" | "image/gif",
          data: base64,
        },
      };

  const instruction = `이 이미지는 한국 고등학교 수학 문제지의 한 쪽입니다. 각 문항을 분리해 추출하세요.
- 수식은 모두 LaTeX로 표기하되, 인라인은 $...$, 블록은 $$...$$ 로 감싼다. 객관식 선지(①~⑤)도 problemLatex에 포함한다.
- $...$ 밖에서는 LaTeX 명령을 하나도 쓰지 않는다. \\begin{...}(tabular·center 등), \\textbf, \\text, \\langle, \\quad, \\\\ 모두 금지(화면에 글자 그대로 나옴). 줄바꿈은 진짜 줄바꿈, 띄어쓰기는 빈칸으로 한다.- <보기> 상자는 아래 모양으로만 적는다. 첫 줄은 "<보기>" 한 줄, 그다음 줄마다 "ㄱ. ", "ㄴ. ", "ㄷ. " 로 시작하고 수식은 $...$로 감싼다. 본문에서 가리킬 때도 "<보기>"라고 쓴다.
  <보기>
  ㄱ. $Q-R^{C}=R$
  ㄴ. $P-R=\\varnothing$
- 그래프·도형·표가 있으면 problemLatex 안에 "[그림]" 한 줄만 남긴다(그림은 이미지로 따로 잘라 보존됨).
- 정답은 적지 않는다(answer 생략). 풀이가 인쇄돼 있으면 solution에 넣는다(없으면 생략).
- 단원(unit)과 난이도(difficulty: 하|중|상|킬러)를 추정해 넣는다(모르면 생략).
- 위치: 이미지 왼쪽 위를 (0,0), 오른쪽 아래를 (1000,1000)으로 보고
  · box: 문항 번호부터 마지막 선지·조건까지 문항 전체를 감싸는 사각형 [x0,y0,x1,y1] (정수)
  · figureBox: 그림·그래프·도형·표가 있을 때 그것만 감싸는 사각형 [x0,y0,x1,y1] (없으면 생략)
  · 2단 편집이면 각 문항은 자기 단 안에만 있다. 이웃 문항이 겹치지 않게 잡는다.
- 쪽 맨 위에 이전 쪽에서 이어진 문항의 일부만 있으면 그 부분은 제외한다.
- 정답표·해설만 있는 쪽이면 {"problems":[]} 를 출력한다.
${hint?.grade ? `- 학년 힌트: ${hint.grade}` : ""}
${hint?.source ? `- 출처 힌트: ${hint.source}` : ""}
반드시 아래 JSON만 출력(다른 텍스트 금지):
{"problems":[{"number":1,"problemLatex":"...","solution":"...","unit":"...","difficulty":"중","box":[60,120,480,430],"figureBox":[120,260,420,400]}]}`;

  const parsed = await askJson(
    "mathExtract",
    {
      model: AI_MODEL,
      max_tokens: 8192,
      messages: [{ role: "user", content: [mediaBlock, { type: "text", text: instruction }] }],
    },
    "문제 인식 결과를 파싱할 수 없습니다."
  );
  const raw = Array.isArray(parsed.problems) ? parsed.problems : [];
  const problems: ExtractedMathProblem[] = raw
    .filter((p: { problemLatex?: string }) => (p.problemLatex ?? "").trim())
    .map((p: ExtractedMathProblem & { box?: unknown; figureBox?: unknown }, i: number) => ({
      number: typeof p.number === "number" ? p.number : i + 1,
      problemLatex: String(p.problemLatex ?? "").trim(),
      // 정답은 이미지 인식에서 받지 않는다: 시험해 보니 인쇄되지 않은 정답을 스스로 풀어 채우고 틀리기도 함
      // → 채점용 정답은 학습지를 만들 때 선생님이 확인·입력
      answer: undefined,
      answerLatex: undefined,
      solution: p.solution ? String(p.solution).trim() : undefined,
      unit: p.unit ? String(p.unit).trim() : undefined,
      difficulty: p.difficulty ? String(p.difficulty).trim() : undefined,
      box: parseBox(p.box),
      figureBox: parseBox(p.figureBox),
    }));
  return { problems };
}
