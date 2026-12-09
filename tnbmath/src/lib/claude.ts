import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/db";
import type { AiKind } from "@/lib/ai-cost";
import { sanitizeSvg } from "@/lib/figure-svg";
import { FIGURE_SPEC_GUIDE, parseFigureSpec, renderFigure } from "@/lib/figure-spec";
import { cleanPrinted, parseNumber, type PrintedAnswer } from "@/lib/math-answer-fill";
import { gradeFromUnit, unitListForPrompt } from "@/lib/math-unit-grade";
import type { VariantImage } from "@/lib/math-variant";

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
  attempts = 3,
  stream = false // 생각(thinking)을 켜 답이 길어질 때: 스트리밍으로 받아야 SDK 시간 제한에 걸리지 않는다
): Promise<T> {
  let lastError = noJsonMessage;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const message = stream ? await client.messages.stream(params).finalMessage() : await client.messages.create(params);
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
  gradeGuess?: string; // 단원(+AI가 본 학년)으로 정한 학년. 모르면 없음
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

// 문제 인식 모드: 정확(Sonnet 5.5) / 절약(Haiku 5.5, 시험 중). 둘 다 생각(thinking)은 끈다(옮겨 적기라 필요 없고 값만 늘어남).
// 원장님 결정 2026-12-09: 예전 Sonnet 4.6(쪽당 약 30원)보다 싸게. 정확도는 같은 PDF를 두 모드로 올려 비교.
export type ExtractMode = "accurate" | "saver";
export const EXTRACT_MODELS: Record<ExtractMode, { model: string; thinking: Record<string, string> }> = {
  accurate: { model: "claude-sonnet-5-5", thinking: { type: "between_tools" } }, // Sonnet 5.5는 disabled가 400 → between_tools가 '끄기'
  saver: { model: "claude-haiku-5-5", thinking: { type: "disabled" } },
};
export const isExtractMode = (v: unknown): v is ExtractMode => v === "accurate" || v === "saver";

// 문제 인식 요청 모양. 매 쪽 똑같은 안내문은 system에 두고 캐시해서(두 번째 쪽부터 안내문 값이 아주 싸짐),
// 쪽마다 다른 힌트(출처·학년·정답 파일)는 user 끝에 둔다. 캐시는 앞부분이 글자 하나까지 같아야 맞는다.
export function extractRequest(
  mode: ExtractMode | "fallback",
  mediaBlock: Anthropic.ContentBlockParam,
  system: string,
  hintText: string,
  maxTokens: number
): Anthropic.MessageCreateParamsNonStreaming {
  const m = mode === "fallback" ? null : EXTRACT_MODELS[mode];
  return {
    model: m?.model ?? AI_MODEL,
    max_tokens: maxTokens,
    ...(m ? { thinking: m.thinking as unknown as Anthropic.ThinkingConfigParam } : {}),
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: [mediaBlock, { type: "text", text: hintText }] }],
  };
}

export async function extractMathProblems(input: {
  base64: string;
  mediaType: string;
  hint?: { source?: string; grade?: string; answerKey?: boolean };
  mode?: ExtractMode;
}): Promise<{ problems: ExtractedMathProblem[]; answers: PrintedAnswer[] }> {
  const { base64, mediaType, hint } = input;
  const mode = input.mode ?? "accurate";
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

  const instruction = `이미지는 한국 고등학교 수학 문제지의 한 쪽입니다. 각 문항을 분리해 추출하세요.
- 수식은 모두 LaTeX로 표기하되, 인라인은 $...$, 블록은 $$...$$ 로 감싼다. 객관식 선지(①~⑤)도 problemLatex에 포함한다.
- $...$ 밖에서는 LaTeX 명령을 하나도 쓰지 않는다. \\begin{...}(tabular·center 등), \\textbf, \\text, \\langle, \\quad, \\\\ 모두 금지(화면에 글자 그대로 나옴). 줄바꿈은 진짜 줄바꿈, 띄어쓰기는 빈칸으로 한다.- <보기> 상자는 아래 모양으로만 적는다. 첫 줄은 "<보기>" 한 줄, 그다음 줄마다 "ㄱ. ", "ㄴ. ", "ㄷ. " 로 시작하고 수식은 $...$로 감싼다. 본문에서 가리킬 때도 "<보기>"라고 쓴다.
  <보기>
  ㄱ. $Q-R^{C}=R$
  ㄴ. $P-R=\\varnothing$
- 그래프·도형·표가 있으면 problemLatex 안에 "[그림]" 한 줄만 남긴다(그림은 이미지로 따로 잘라 보존됨).
- 정답은 적지 않는다(answer 생략). 풀이가 인쇄돼 있으면 solution에 넣는다(없으면 생략).
- 단원(unit)과 난이도(difficulty: 하|중하|중|상|최상)를 추정해 넣는다(모르면 생략).
  · unit은 아래 단원표의 단원 이름을 글자 그대로 쓴다(예: "도형의 닮음"). grade에는 그 단원의 학년(예: "중2")을 쓴다.
  · 학년은 문제 내용(배우는 개념)으로 판단한다. 시험지 제목의 학년은 참고만 한다.
  단원표(학년 과정: 단원 / 단원 …):
${unitListForPrompt()}
- 위치: 이미지 왼쪽 위를 (0,0), 오른쪽 아래를 (1000,1000)으로 보고
  · box: 문항 번호부터 마지막 선지·조건까지 문항 전체를 감싸는 사각형 [x0,y0,x1,y1] (정수)
  · figureBox: 그림·그래프·도형·표가 있을 때 그것만 감싸는 사각형 [x0,y0,x1,y1] (없으면 생략)
  · 2단 편집이면 각 문항은 자기 단 안에만 있다. 이웃 문항이 겹치지 않게 잡는다.
- 쪽 맨 위에 이전 쪽에서 이어진 문항의 일부만 있으면 그 부분은 제외한다.
- 정답표·정답과 해설 쪽이면 problems는 빈 배열로 두고, 인쇄된 정답을 answers에 문항 번호별로 적는다.
  · 쪽에 인쇄된 정답만 옮긴다. 직접 풀어서 채우지 않는다. 해설만 있으면 해설에 표시된 최종 답(예: "정답 ③", "∴ 12")을 적는다.
  · 객관식은 ①~⑤ 원문자로, 주관식은 최종 답만(수식은 $ 없이 LaTeX). 단위·글자는 \\text 없이 그냥 쓴다(예: 250m, 60cm^2, x=4, y=6).
  · 번호가 분명하지 않은 답은 적지 않는다.
  · 해설(풀이)이 인쇄돼 있으면 그 문항의 solution에 그대로 옮긴다(수식은 $...$, 위 LaTeX 규칙 그대로). 문제 본문을 다시 적지는 않는다. 해설이 없으면 solution 생략.
  · 쪽 맨 위에 이전 쪽에서 이어진 해설이 있고 번호를 알 수 있으면 그 번호로 solution만 적는다(answer 생략).
- 문제 쪽이면 answers는 생략한다.
- 사용자 메시지에 힌트(정답 파일 여부·학년·출처)가 있으면 따른다.
반드시 아래 JSON만 출력(다른 텍스트 금지):
{"problems":[{"number":1,"problemLatex":"...","solution":"...","unit":"...","grade":"중2","difficulty":"중","box":[60,120,480,430],"figureBox":[120,260,420,400]}],"answers":[{"number":63,"answer":"③","solution":"..."}]}`;

  const hintText = [
    "이 쪽을 위 규칙대로 JSON으로 적으세요.",
    hint?.answerKey ? `- 이 쪽은 '정답 및 해설' 파일의 한 쪽이다. 해설에 문제가 다시 실려 있어도 problems는 빈 배열로 두고 answers(정답과 인쇄된 해설)만 적는다.` : "",
    hint?.grade ? `- 학년 힌트: ${hint.grade}` : "",
    hint?.source ? `- 출처 힌트: ${hint.source}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const maxTokens = hint?.answerKey ? 16000 : 8192; // 해설까지 옮기면 답이 길어짐
  const noJson = "문제 인식 결과를 파싱할 수 없습니다.";
  let parsed;
  try {
    parsed = await askJson("mathExtract", extractRequest(mode, mediaBlock, instruction, hintText, maxTokens), noJson);
  } catch (e) {
    // 새 모델을 못 쓰는 계정·지역이면(400·404) 예전 모델로 한 번 더. 잔액 부족(400)이면 이것도 실패해 같은 오류가 나온다.
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    if (status !== 400 && status !== 404) throw e;
    console.error(`문제 인식 ${mode} 모델 실패, 예전 모델로 다시:`, e);
    parsed = await askJson("mathExtract", extractRequest("fallback", mediaBlock, instruction, hintText, maxTokens), noJson);
  }
  const raw = Array.isArray(parsed.problems) ? parsed.problems : [];
  const problems: ExtractedMathProblem[] = raw
    .filter((p: { problemLatex?: string }) => (p.problemLatex ?? "").trim())
    .map((p: ExtractedMathProblem & { box?: unknown; figureBox?: unknown }, i: number) => ({
      number: parseNumber(p.number) ?? i + 1, // "09"·"9번"도 9로
      problemLatex: String(p.problemLatex ?? "").trim(),
      // 정답은 이미지 인식에서 받지 않는다: 시험해 보니 인쇄되지 않은 정답을 스스로 풀어 채우고 틀리기도 함
      // → 채점용 정답은 학습지를 만들 때 선생님이 확인·입력
      answer: undefined,
      answerLatex: undefined,
      solution: p.solution ? String(p.solution).trim() : undefined,
      unit: p.unit ? String(p.unit).trim() : undefined,
      difficulty: p.difficulty ? String(p.difficulty).trim() : undefined,
      gradeGuess: gradeFromUnit(p.unit ? String(p.unit) : null, (p as { grade?: unknown }).grade as string) ?? undefined,
      box: parseBox(p.box),
      figureBox: parseBox(p.figureBox),
    }));
  // 쪽마다 합치지 않고 그대로 돌려준다(해설만 있는 줄도). 모든 쪽을 읽은 뒤 브라우저가 번호별로 합친다
  return { problems, answers: cleanPrinted(parsed.answers) };
}

interface RedrawInput {
  base64: string;
  mediaType: "image/png" | "image/jpeg";
  problemLatex?: string;
  note?: string;
}

// 문제 그림(잘라 낸 원본 이미지)을 보고 인쇄용 깨끗한 SVG로 새로 그린다.
// 1) 설계도 방식(먼저): AI는 축 범위·함수식·점 좌표·이름만 적고, 그리기는 figure-spec.ts가 한다
//    → 곡선이 식대로 정확하고 모든 그림의 선·글자·화살표 모양이 같다. 설계도가 틀리면 이유를 알려 주고 한 번 더.
// 2) 그래도 못 쓰면 예전 방식(AI가 SVG를 직접 그림)으로 그린다.
export async function redrawFigure(input: RedrawInput): Promise<string> {
  try {
    const svg = await redrawBySpec(input);
    if (svg) return svg;
  } catch (e) {
    console.warn("설계도 방식 실패, 예전 방식으로 그림:", e);
  }
  return redrawBySvg(input, 1); // 시간 제한(120초) 안에 끝나게 예전 방식은 한 번만
}

async function redrawBySpec(input: RedrawInput): Promise<string | null> {
  const base = `이 이미지는 한국 고등학교 수학 문제에 딸린 그림(그래프·도형·표)입니다. 이 그림을 시험지에 다시 인쇄하려고 합니다.
이미지 가장자리에 문제 글이나 선지가 조금 잘려 들어와 있으면 그것은 그림이 아니므로 무시한다.
${input.problemLatex ? `참고용 문제 본문(그래프 식·좌표·길이 확인용. 그림에 없는 내용을 더 그리지는 말 것):\n${input.problemLatex.slice(0, 2000)}\n` : ""}${
    input.note ? `선생님 요청(가장 우선): ${input.note.slice(0, 500)}\n` : ""
  }
${FIGURE_SPEC_GUIDE}`;
  let feedback = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const message = await client.messages.create({
      model: AI_MODEL,
      max_tokens: 6000,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: input.mediaType, data: input.base64 } },
            { type: "text", text: base + feedback },
          ],
        },
      ],
    });
    await logUsage("figureRedraw", message);
    const block = message.content.find((b) => b.type === "text");
    const text = block?.type === "text" ? block.text : "";
    const m = text.match(/```(?:json)?\s*([\s\S]*?)```/) || text.match(/\{[\s\S]*\}/);
    let raw: unknown = null;
    try {
      raw = m ? JSON.parse((m[1] ?? m[0]).replace(/^\s*\/\/.*$/gm, "")) : null;
    } catch {
      raw = null;
    }
    const parsed = raw ? parseFigureSpec(raw) : { error: "JSON을 읽지 못했어요" };
    if ("spec" in parsed) {
      const svg = sanitizeSvg(renderFigure(parsed.spec));
      if (svg) return svg;
      feedback = "\n\n지난 설계도로 그림을 만들지 못했어요. 형식을 지켜 다시 적어 주세요.";
    } else {
      feedback = `\n\n지난 설계도의 문제: ${parsed.error}. 고쳐서 다시 적어 주세요.`;
    }
  }
  return null;
}

async function redrawBySvg(input: RedrawInput, attempts = 2): Promise<string> {
  const instruction = `이 이미지는 한국 고등학교 수학 문제에 딸린 그림(그래프·도형·표)입니다. 이 그림을 시험지에 인쇄할 깨끗한 SVG로 새로 그리세요.
${input.problemLatex ? `참고용 문제 본문(그래프 식·길이·각도 확인용. 그림에 없는 내용을 더 그리지는 말 것):\n${input.problemLatex.slice(0, 2000)}\n` : ""}
그리는 규칙
- 원본에 있는 것만 같은 배치·비율로 그린다. 답이나 풀이, 원본에 없는 점·선·글자를 더하지 않는다.
- 함수 그래프: 좌표축(끝에 화살표), 원점 O, 축 이름 x·y, 눈금 숫자, 점근선·점선을 원본대로. 문제 본문에 식이 있으면 그 식으로 좌표를 계산해 곡선을 정확히 그린다(path 또는 점을 촘촘히 찍은 polyline). 식이 없으면 원본 모양을 따라 매끄럽게 그린다.
- 도형: 길이 비율과 각도를 원본대로, 직각 표시·같은 길이 표시·호 표시도 그대로. 색칠된 영역은 연한 회색(#d9d9d9).
- 표: rect·line과 text로 칸을 그린다.
- 검은 선, 흰 바탕(배경 사각형 넣지 말 것). 주요 선 stroke-width 1.5, 축 1.2, 보조선은 stroke-dasharray="4 3".
- 글자: 변수·점 이름은 font-family="Times New Roman, serif" font-style="italic", 숫자는 기울이지 않는다. 글자 크기 16 안팎. 아래첨자·위첨자는 tspan에 baseline-shift="sub"/"super"와 작은 font-size. 그리스 문자·기호는 유니코드 글자(θ, π, ∠, ′)로 쓴다.
- viewBox는 원본 가로세로 비율을 따르고 가로 400~600으로 잡는다. 글자가 잘리지 않게 여백을 둔다.
- 쓸 수 있는 태그: svg, g, defs, marker, line, polyline, polygon, path, circle, ellipse, rect, text, tspan. style 태그·class·foreignObject·image·script는 쓰지 않는다(속성으로 직접 지정).
${input.note ? `- 선생님 요청(가장 우선): ${input.note.slice(0, 500)}\n` : ""}SVG 하나만 출력한다(<svg 로 시작해 </svg>로 끝남, 설명 글 금지).`;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const message = await client.messages.create({
      model: AI_MODEL,
      max_tokens: 12000,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: input.mediaType, data: input.base64 } },
            { type: "text", text: instruction },
          ],
        },
      ],
    });
    await logUsage("figureRedraw", message);
    const block = message.content.find((b) => b.type === "text");
    const svg = sanitizeSvg(block?.type === "text" ? block.text : "");
    if (svg) return svg;
  }
  throw new Error("AI가 그림을 그리지 못했어요. 잠시 뒤 '다시 그리기'를 눌러 주세요.");
}

// AI 변형 문제: 만들기와 따로 풀어 보기(검수). 글 만들기·판정은 src/lib/math-variant.ts
// 그림 문제는 원본 그림(generate)·새 그림(solve)을 이미지로 함께 보낸다.
// 그림과 숫자를 함께 맞추는 일이라 새 모델(PHOTO_MODEL) + 생각(thinking)으로 한다(원장님 결정 2026-12-09).
// 새 모델을 못 쓰면(400·404) 예전 모델로 한 번 더.
async function askFigureJson(kind: AiKind, content: Anthropic.ContentBlockParam[], noJson: string): Promise<unknown> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content }];
  try {
    return await askJson(kind, { model: PHOTO_MODEL, max_tokens: 32000, thinking: { type: "adaptive" }, output_config: { effort: "medium" }, messages }, noJson, 2, true);
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    if (status !== 400 && status !== 404) throw e;
    console.error("그림 변형 새 모델 실패, 예전 모델로 다시:", e);
    return askJson(kind, { model: AI_MODEL, max_tokens: 16000, messages }, noJson, 2);
  }
}

const imageBlock = (img: VariantImage): Anthropic.ContentBlockParam => ({ type: "image", source: { type: "base64", media_type: img.mediaType, data: img.base64 } });

export const variantAi = {
  generate: (prompt: string, image?: VariantImage) =>
    image
      ? askFigureJson("variant", [imageBlock(image), { type: "text", text: prompt }], "변형 문제 결과를 읽지 못했어요.")
      : askJson("variant", { model: AI_MODEL, max_tokens: 8000, messages: [{ role: "user", content: prompt }] }, "변형 문제 결과를 읽지 못했어요."),
  // images[i]: 문제 i의 새 그림. original: 원본 그림(있으면 새 그림이 같은 모양인지도 본다)
  solve: (prompt: string, images?: (VariantImage | null)[], original?: VariantImage | null) => {
    const blocks: Anthropic.ContentBlockParam[] = [];
    if (original) blocks.push({ type: "text", text: "[원본 그림]" }, imageBlock(original));
    (images ?? []).forEach((img, i) => {
      if (img) blocks.push({ type: "text", text: `[문제 ${i + 1} 그림]` }, imageBlock(img));
    });
    return blocks.length
      ? askFigureJson("verify", [...blocks, { type: "text", text: prompt }], "다시 풀어 보기 결과를 읽지 못했어요.")
      : askJson("verify", { model: AI_MODEL, max_tokens: 8000, messages: [{ role: "user", content: prompt }] }, "다시 풀어 보기 결과를 읽지 못했어요.");
  },
};

// 원본 그림 설계도 만들기·검사(src/lib/figure-origin.ts). 변형과 같은 모델·생각으로.
export const originAi = {
  spec: (prompt: string, image: VariantImage) => askFigureJson("variant", [imageBlock(image), { type: "text", text: prompt }], "그림 설계도를 읽지 못했어요."),
  check: (prompt: string, original: VariantImage, render: VariantImage) =>
    askFigureJson(
      "variant",
      [{ type: "text", text: "[원본 그림]" }, imageBlock(original), { type: "text", text: "[다시 그린 그림]" }, imageBlock(render), { type: "text", text: prompt }],
      "그림 비교 결과를 읽지 못했어요."
    ),
};

// 문제은행 문제에 유형코드 붙이기(한 번에 여러 문제). 후보 목록은 캐시해 같은 학년 묶음끼리 싸게 쓴다.
// 글 만들기·답 검사는 src/lib/math-auto-type.ts
export async function classifyMathTypes(system: string, user: string): Promise<unknown> {
  return askJson(
    "autoType",
    {
      model: AI_MODEL,
      max_tokens: 2000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    },
    "유형 분류 결과를 읽지 못했어요."
  );
}

// 문제은행 정답 채우기용 풀이(같은 글을 두 번 따로 보내 답이 같을 때만 쓴다). 글은 math-variant의 buildSolvePrompt
export async function solveForAnswers(prompt: string): Promise<unknown> {
  return askJson("autoAnswer", { model: AI_MODEL, max_tokens: 12000, messages: [{ role: "user", content: prompt }] }, "풀이 결과를 읽지 못했어요.");
}

// 학생이 찍은 "번호. 답" 종이 사진 읽기(학생 앱 사진으로 답 채우기). 글은 photo-answers.ts photoPrompt, 정리는 cleanPhotoAnswers
export type PhotoPiece = { base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };
// 사진 읽기는 손글씨·수식 인식이 더 나은 새 모델을 쓴다(원장님 결정 2026-12-09). 생각(thinking)은 켜 두고 깊이는 'medium'.
// 새 모델을 못 쓰는 경우(계정에 아직 없음 등 400·404)만 예전 모델로 한 번 더 읽는다.
export const PHOTO_MODEL = "claude-sonnet-5-5";

export async function readAnswerPhoto(input: { pieces: PhotoPiece[]; prompt: string }): Promise<unknown> {
  const content: Anthropic.ContentBlockParam[] = [
    ...input.pieces.map((p) => ({ type: "image" as const, source: { type: "base64" as const, media_type: p.mediaType, data: p.base64 } })),
    { type: "text", text: input.prompt },
  ];
  const messages: Anthropic.MessageParam[] = [{ role: "user", content }];
  const noJson = "사진에서 답을 읽지 못했어요.";
  try {
    const parsed = await askJson(
      "photoAnswer",
      { model: PHOTO_MODEL, max_tokens: 16000, thinking: { type: "adaptive" }, output_config: { effort: "medium" }, messages },
      noJson,
      2
    );
    return parsed?.answers;
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    if (status !== 400 && status !== 404) throw e;
    console.error("사진 읽기 새 모델 실패, 예전 모델로 다시:", e);
    const parsed = await askJson("photoAnswer", { model: AI_MODEL, max_tokens: 3000, messages }, noJson);
    return parsed?.answers;
  }
}
