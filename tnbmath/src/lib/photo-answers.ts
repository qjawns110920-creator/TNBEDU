// 학생이 "번호와 답만 적은 종이"를 찍어 올리면, AI가 읽은 목록을 학생 앱 답 칸에 넣을 모양으로 정리한다(순수 함수).
// - 객관식: ③, 3, (3), 3번 → ③ (선지 수를 넘으면 비우고 '확인')
// - 주관식: 손으로 치는 모양(2√3, 1/2, x², π, ≤)으로. LaTeX가 와도 answerText로 바꾼다.
// - 못 읽은 번호(missing)·애매한 번호(check)는 화면에서 노란색으로 보여 학생이 고치게 한다.
// - 학습지에 없는 번호(extra)는 버리고 알려만 준다. 같은 번호가 두 번 나오면 앞의 것을 쓰고 '확인'.
import { answerText } from "@/lib/math-answer";

export const PHOTO_READS_PER_ASSIGNMENT = 3;
// 학생 앱은 사진 한 장을 긴 쪽으로 반씩(조금 겹치게) 나눠 두 조각으로 보낸다 → 조각마다 글씨가 약 2배 크게 보인다.
// 서버(Vercel)가 받는 요청은 4.5MB까지라 조각 합계는 4MB까지(보통 조각당 0.3~0.8MB).
export const PHOTO_MAX_PIECES = 2;
export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;

const CIRCLE = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"];

export interface PhotoItem {
  number: number;
  choicesCount: number | null; // 객관식이면 선지 수
}

export interface PhotoFill {
  number: number;
  value: string;
  status: "ok" | "check"; // check = 학생이 꼭 확인
}

export interface PhotoResult {
  fills: PhotoFill[];
  missing: number[]; // 사진에서 못 찾은 번호
  extra: number[]; // 학습지에 없는 번호(버림)
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isInteger(v)) return v;
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(\d{1,3})\s*(?:번|\.|\))?$/);
  return m ? Number(m[1]) : null;
}

// 객관식 답 → ①~⑩ (못 읽으면 null)
export function choiceValue(raw: string, count: number): string | null {
  const s = raw.trim().replace(/\s+/g, "").replace(/번$/, "").replace(/^\((.*)\)$/, "$1");
  let n: number | null = null;
  const ci = CIRCLE.indexOf(s);
  if (ci >= 0) n = ci + 1;
  else if (/^\d{1,2}$/.test(s)) n = Number(s);
  if (n === null || n < 1 || n > count) return null;
  return CIRCLE[n - 1];
}

// 주관식 답 → 손으로 치는 모양
// JSON 안의 LaTeX에서 역슬래시를 한 번만 쓰면 \frac의 \f, \times의 \t, \neq의 \n, \binom의 \b가
// 제어 문자로 바뀌어 버린다 → 원래 명령으로 되살린다.
export function repairLatexEscapes(raw: string): string {
  return raw
    .replace(/\f/g, "\\f")
    .replace(/\x08/g, "\\b")
    .replace(/\t(?=[a-zA-Z])/g, "\\t")
    .replace(/\n(?=[a-zA-Z])/g, "\\n")
    .replace(/\r(?=[a-zA-Z])/g, "\\r")
    .replace(/\v(?=[a-zA-Z])/g, "\\v");
}

export function freeValue(raw: string): string {
  return answerText(repairLatexEscapes(raw))
    .replace(/[−–—]/g, "-")
    .replace(/^답\s*[:：]?\s*/, "")
    .trim();
}

export function cleanPhotoAnswers(items: PhotoItem[], raw: unknown): PhotoResult {
  const byNumber = new Map(items.map((it) => [it.number, it]));
  const rows = Array.isArray(raw) ? raw : [];
  const seen = new Map<number, PhotoFill>();
  const extra = new Set<number>();
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const n = toNumber(o.number);
    if (n === null) continue;
    const it = byNumber.get(n);
    if (!it) {
      extra.add(n);
      continue;
    }
    const text = typeof o.answer === "string" ? o.answer : typeof o.answer === "number" ? String(o.answer) : "";
    const unsure = o.unsure === true;
    let value = "";
    let ok = !unsure;
    if (it.choicesCount) {
      const c = choiceValue(text, it.choicesCount);
      if (c) value = c;
      else ok = false;
    } else {
      value = freeValue(text);
      if (!value) ok = false;
    }
    const prev = seen.get(n);
    if (prev) {
      // 같은 번호가 또: 값이 다르면 앞의 것을 두고 '확인'
      if (prev.value !== value) prev.status = "check";
      continue;
    }
    if (!value && !text.trim()) continue; // 빈 답은 못 읽은 것으로 센다
    seen.set(n, { number: n, value, status: ok ? "ok" : "check" });
  }
  const fills = items.filter((it) => seen.has(it.number)).map((it) => seen.get(it.number)!);
  const missing = items.filter((it) => !seen.has(it.number)).map((it) => it.number);
  return { fills, missing, extra: [...extra].sort((a, b) => a - b) };
}

// AI에게 줄 안내(문항 목록을 함께 준다: 몇 번이 객관식이고 선지가 몇 개인지)
export function photoPrompt(items: PhotoItem[]): string {
  const list = items.map((it) => `${it.number}번: ${it.choicesCount ? `객관식(①~${CIRCLE[it.choicesCount - 1]})` : "주관식"}`).join("\n");
  return `학생이 수학 숙제의 답을 적은 종이를 찍은 사진입니다. 종이는 둘 중 하나입니다.
(가) 인쇄된 답안지: 번호가 인쇄돼 있고, 객관식은 1~5 동그라미 중 학생이 칠하거나 동그라미·✓·×로 표시한 번호가 답, 주관식은 네모 칸에 손글씨로 쓴 것이 답.
(나) 빈 종이: "번호. 답" 모양으로 손글씨로 적은 것.
사진 한 장을 위·아래(또는 왼쪽·오른쪽) 두 조각으로 나눠 크게 보냈을 수 있습니다. 조각은 가운데가 조금 겹치니, 두 조각에 같은 번호가 보이면 한 번만 적으세요.
사진에 적힌 그대로 읽어 주세요. 문제를 풀거나 답을 고치거나 간단히 하지 마세요(학생이 2/4라고 썼으면 2/4). 글자 하나하나를 천천히 보세요: π(파이)와 숫자 n·11, 분수의 분자·분모, 비(a:b)의 쌍점, 빼기표(−), 지수(작게 위에 쓴 글자)와 밑(log 아래 작은 글자), x와 ×, 1과 l, 0과 o·θ, 2와 z, 5와 s, e와 c를 특히 조심하세요.

이 숙제의 문항:
${list}

규칙:
- 객관식은 학생이 적은 번호를 ①~⑤ 같은 동그라미 숫자로 적으세요.
- 주관식은 학생이 쓴 모양 그대로 LaTeX로 적으세요($ 없이). 구조가 정확해야 합니다:
  · 분수는 가로선 위가 분자, 아래가 분모: \\frac{1+\\sqrt{5}}{2}. 분자·분모가 길어도 어디까지가 분수인지 정확히.
  · 루트: 2\\sqrt{3}, \\sqrt{x+1}, 세제곱근 \\sqrt[3]{2}. 루트 기호가 덮는 범위를 정확히.
  · 거듭제곱: x^{2}, e^{2x}, 2^{x+1} (위첨자 전체를 { } 안에).
  · 삼각함수: \\sin x, \\cos 2x, \\tan\\frac{\\pi}{3}, \\sin^{2}x, 각도는 30^\\circ.
  · 로그: \\log_{2}8(밑은 아래 작은 글자), 밑이 없으면 \\log 100, 자연로그 \\ln 2, 자연상수 e.
  · 극한·적분·합이 답에 있으면: \\lim_{x\\to 0}, \\int_{0}^{1}, \\sum_{k=1}^{n}, 무한대 \\infty.
  · 파이는 \\pi, 비는 2:3처럼 쌍점 그대로, 부등호는 \\le \\ge < >, 순서쌍은 (1, 2), 여러 답은 쉼표로.
  · 한글·단위가 있으면 그대로(예: 3cm, 풀이 참조).
- 위 기호 중 하나라도 들어간 복잡한 답(분수 안의 루트·지수, 로그의 밑, 삼각함수, 극한·적분·합)은 한 글자라도 확실하지 않으면 "unsure": true. 애매한데 확실하다고 하는 것보다 확인을 부탁하는 편이 낫습니다.
- 글씨가 흐리거나 두 가지로 읽히면 가장 그럴듯한 쪽을 적고 "unsure": true.
- 답안지 객관식에서 표시가 두 개 이상이거나 지운 흔적 때문에 애매하면 가장 또렷한 쪽을 적고 "unsure": true. 아무 표시도 없는 번호는 넣지 마세요.
- 사진에 없는 번호는 넣지 마세요. 지운 흔적(줄 긋기)이 있는 답은 지운 뒤 다시 쓴 답을 읽으세요.

JSON 한 덩어리로만 답하세요. JSON 문자열 안에서는 역슬래시를 두 번 씁니다(\\\\frac):
{"answers":[{"number":1,"answer":"③","unsure":false},{"number":2,"answer":"\\\\frac{1+\\\\sqrt{5}}{2}","unsure":false}]}`;
}
