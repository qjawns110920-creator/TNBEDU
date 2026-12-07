// 문제 본문 글자를 "보통 글" 덩어리와 "<보기> 상자" 덩어리로 나눈다.
// KaTeX가 그리지 못하는 LaTeX 문서 명령(\begin{tabular}, 수식 밖의 \langle 등)을 화면용으로 정리한다.
// 학생 앱(tnbmath-student/src/lib/problem-layout.ts)에도 같은 파일이 있다. 고치면 둘 다 고친다.

export type LayoutBlock =
  | { kind: "text"; text: string }
  | { kind: "box"; title: string; lines: string[] };

const MATH_RE = /\$\$[\s\S]+?\$\$|\$[^$]+?\$/g;

// 수식($...$) 밖의 글자에만 fn을 적용한다.
function mapOutsideMath(text: string, fn: (s: string) => string): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(MATH_RE)) {
    out += fn(text.slice(last, m.index)) + m[0];
    last = (m.index ?? 0) + m[0].length;
  }
  return out + fn(text.slice(last));
}

// 수식 밖에 잘못 나온 기호 명령 → 글자
const SYMBOLS: Record<string, string> = {
  sim: "∼", to: "→", rightarrow: "→", Rightarrow: "⇒", Leftrightarrow: "⇔", cap: "∩", cup: "∪",
  subset: "⊂", subseteq: "⊆", supset: "⊃", in: "∈", notin: "∉", varnothing: "∅", emptyset: "∅",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", times: "×", cdot: "·", pm: "±",
  circ: "°", triangle: "△", angle: "∠", pi: "π", infty: "∞", cdots: "⋯", ldots: "…", dots: "…",
};

// 수식 밖에 남은 LaTeX 문서 명령을 화면용 글자로 바꾼다.
// (AI가 \begin{center}, \textbf{...}, \quad, \\ 같은 문서 명령을 섞어 쓰는 경우가 있다)
function cleanPlain(s: string): string {
  let t = s
    .replace(/\\langle\s*/g, "〈")
    .replace(/\s*\\rangle/g, "〉")
    .replace(/\\begin\{[a-zA-Z*]+\}(?:\[[^\]]*\])?|\\end\{[a-zA-Z*]+\}/g, "\n")
    .replace(/\\\\(?:\[[^\]]*\])?|\\newline\b|\\par\b/g, "\n")
    .replace(/\\qquad\b/g, "    ")
    .replace(/\\quad\b|\\[,;: ]/g, " ")
    .replace(/\\[hv]space\*?\{[^{}]*\}/g, " ")
    .replace(/\\(?:hline|noindent|centering|medskip|smallskip|bigskip|vfill|hfill)\b/g, "");
  // \textbf{X}, \underline{X} 같은 글자 꾸밈 명령은 안쪽 글자만 남긴다(안쪽부터 여러 번)
  for (let i = 0; i < 3; i++) t = t.replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?\{([^{}]*)\}/g, "$1");
  t = t.replace(/\\([a-zA-Z]+)\b\s?/g, (_, name: string) => SYMBOLS[name] ?? "");
  return t;
}

// ── $ 없이 적힌 수식 감싸기 ──
// AI가 정답·해설·본문을 적을 때 $를 빠뜨리는 일이 있다(예: "h(x)=\begin{cases}…", "x^2+2x", "따라서 \frac{1}{2}").
// 수식 밖 글자에서 "한글·원문자로 끊긴 덩어리" 중 수식 표시가 있는 것만 $...$로 감싼다.
// \begin{tabular}, \textbf, \langle, \quad 같은 문서 명령은 수식이 아니므로 그대로 두고 cleanPlain이 정리한다.
const BREAK = "가-힣ㄱ-ㅎㅏ-ㅣ①-⑳";
const MATH_CMD =
  /\\(?:d?t?frac|sqrt|left|right|sum|int|lim|log|ln|sin|cos|tan|overline|overrightarrow|vec|bar|hat|binom|alpha|beta|gamma|theta|pi|infty|leq?|geq?|neq?|times|div|pm|mp|cdot|circ|angle|triangle|sim|to|in|notin|cap|cup|subset|subseteq|varnothing|emptyset|cdots|ldots|Rightarrow|Leftrightarrow|therefore|because|perp|parallel|equiv|approx)(?![a-zA-Z])/;
const MATH_ENV = "cases|pmatrix|bmatrix|vmatrix|matrix|aligned|gathered";
const ENV_START = new RegExp(`\\\\begin\\{(?:${MATH_ENV})\\}`);
const ENV_RE = new RegExp(`[^\\n$${BREAK}]*\\\\begin\\{(${MATH_ENV})\\}[\\s\\S]*?\\\\end\\{\\1\\}[^\\n$${BREAK}]*`, "g");
const RUN_RE = new RegExp(`[^\\n${BREAK}]+`, "g");

function hasMathSign(s: string): boolean {
  return MATH_CMD.test(s) || ENV_START.test(s) || /[A-Za-z0-9)}\]|]\s*[\^_]\s*[{A-Za-z0-9(\\-]/.test(s);
}

// 덩어리 앞뒤의 문장부호·짝 안 맞는 괄호는 수식 밖으로 뺀다: ", x^2>0)" → ", " + "x^2>0" + ")"
function splitEdges(run: string): [string, string, string] {
  let a = 0;
  let b = run.length;
  const count = (s: string, ch: string) => s.split(ch).length - 1;
  for (;;) {
    const was = a * 100000 + b;
    while (a < b && /[\s,.:;!?]/.test(run[a])) a++;
    while (b > a && /[\s,.:;!?]/.test(run[b - 1])) b--;
    const core = run.slice(a, b);
    if (core.startsWith("(") && count(core, "(") > count(core, ")")) a++;
    else if (core.endsWith(")") && count(core, ")") > count(core, "(")) b--;
    if (was === a * 100000 + b) break;
  }
  return [run.slice(0, a), run.slice(a, b), run.slice(b)];
}

function wrapRun(run: string): string {
  if (!hasMathSign(run)) return run;
  const [pre, core, post] = splitEdges(run);
  return core ? `${pre}$${core.replace(/\s*\n\s*/g, " ")}$${post}` : run;
}

// 수식 밖 글자 한 조각에서 $ 없는 수식을 찾아 감싼다
function wrapBareMath(s: string): string {
  // 1) 여러 줄에 걸친 cases·행렬은 앞뒤(같은 줄, 한글 전까지)와 함께 한 덩어리로
  const withEnv = s.replace(ENV_RE, (m) => wrapRun(m));
  // 2) 나머지는 한글·원문자로 끊긴 덩어리마다
  return mapOutsideMath(withEnv, (t) => t.replace(RUN_RE, wrapRun));
}

// \( … \) / \[ … \] 수식 표시를 $ / $$로 바꾼다(표의 줄 간격 "\\[2mm]"는 건드리지 않음)
function normalizeDelimiters(text: string): string {
  return text
    .replace(/(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]/g, (_m, b: string) => `$$${b}$$`)
    .replace(/(?<!\\)\\\(([\s\S]+?)(?<!\\)\\\)/g, (_m, b: string) => `$${b}$`);
}

// 글 전체 정리: \( \) 바꾸기 + $ 없는 수식 감싸기. 정답·해설처럼 <보기> 상자가 없는 글에도 같은 규칙.
export function fixMathText(text: string): string {
  if (!text) return "";
  return mapOutsideMath(normalizeDelimiters(text), wrapBareMath);
}

// KaTeX에 넘기기 전 수식 한 조각 정리: 수식 속 한글은 \text{}로(그냥 두면 띄어쓰기가 사라짐)
export function katexReady(seg: string): string {
  return seg
    .split(/(\\(?:text|textrm|mbox|mathrm)\s*\{[^{}]*\})/)
    .map((part, i) => (i % 2 ? part : part.replace(new RegExp(`[${BREAK}][${BREAK}\\s]*`, "g"), (h) => `\\text{${h}}`)))
    .join("");
}

const TITLE_RE = /^\s*[<〈＜《]\s*보\s*기\s*[>〉＞》]\s*$/;
const ITEM_RE = /^\s*[ㄱㄴㄷㄹㅁ]\s*[.．)]/;

// 상자 안 한 줄: 수식 표시가 없는데 LaTeX 기호가 있으면 "ㄱ." 뒤를 수식으로 감싼다.
function fixLine(line: string): string {
  let s = line.trim();
  if (!s.includes("$") && /[\\^_]/.test(s)) {
    const m = s.match(/^([ㄱㄴㄷㄹㅁ]\s*[.．)]\s*)([\s\S]*)$/);
    s = m ? `${m[1]}$${m[2].trim()}$` : `$${s}$`;
  }
  return mapOutsideMath(s, cleanPlain).trim();
}

function tabularToBox(body: string): LayoutBlock {
  const rows = body
    .replace(/\\hline/g, "")
    .split(/\\\\/)
    .map((r) => r.split(/(?<!\\)&/).map((c) => c.trim()).filter(Boolean).join("  "))
    .map((r) => r.trim())
    .filter(Boolean);
  let title = "보기";
  if (rows.length && TITLE_RE.test(cleanPlain(rows[0].replace(/\$/g, "")))) rows.shift();
  else if (rows.length && /보\s*기/.test(rows[0]) && !ITEM_RE.test(rows[0])) {
    title = cleanPlain(rows.shift()!.replace(/\$/g, "")).replace(/[<>〈〉＜＞《》]/g, "").trim() || "보기";
  }
  return { kind: "box", title, lines: rows.map(fixLine) };
}

const TABULAR_RE = /\\begin\{(?:tabular|array)\}(?:\{[^}]*\})?([\s\S]*?)\\end\{(?:tabular|array)\}/g;

export function layoutProblemText(raw: string): LayoutBlock[] {
  if (!raw) return [];
  const text = normalizeDelimiters(raw);
  const blocks: LayoutBlock[] = [];
  const pushText = (t: string) => {
    const cleaned = mapOutsideMath(mapOutsideMath(t, wrapBareMath), cleanPlain);
    if (!cleaned) return;
    // 일반 글 안의 "<보기>" 줄 + ㄱ.ㄴ.ㄷ. 줄들을 상자로 묶는다
    const lines = cleaned.split("\n");
    let buf: string[] = [];
    const flush = () => {
      if (buf.length) blocks.push({ kind: "text", text: buf.join("\n") });
      buf = [];
    };
    for (let i = 0; i < lines.length; i++) {
      if (TITLE_RE.test(lines[i])) {
        const items: string[] = [];
        let j = i + 1;
        while (j < lines.length && (ITEM_RE.test(lines[j]) || (items.length === 0 && !lines[j].trim()))) {
          if (lines[j].trim()) items.push(fixLine(lines[j]));
          j++;
        }
        if (items.length) {
          flush();
          blocks.push({ kind: "box", title: "보기", lines: items });
          i = j - 1;
          continue;
        }
      }
      buf.push(lines[i]);
    }
    flush();
  };

  // tabular는 수식 기호($)로 감싸여 있을 수도 있어서 수식 나누기 전에 먼저 찾는다
  // 표를 감싼 $ 또는 $$가 있으면(바로 앞뒤에 같은 개수) 함께 벗긴다
  const matches = [...text.matchAll(TABULAR_RE)];
  let last = 0;
  matches.forEach((m, k) => {
    let start = m.index ?? 0;
    let end = start + m[0].length;
    const nextStart = k + 1 < matches.length ? (matches[k + 1].index ?? text.length) : text.length;
    const before = text.slice(last, start).match(/(\$\$|\$)\s*$/);
    const after = text.slice(end, nextStart).match(/^\s*(\$\$|\$)/);
    // 앞쪽 $ 개수로 "열린 수식 안"인지 본다($x$ 뒤에 붙은 표의 $를 잘못 떼지 않게)
    const dollars = (text.slice(last, start).match(/\$/g) ?? []).length;
    const opened = before?.[1] === "$$" ? dollars % 4 === 2 : dollars % 2 === 1;
    if (before && after && before[1] === after[1] && opened) {
      start -= before[0].length;
      end += after[0].length;
    }
    pushText(text.slice(last, start));
    blocks.push(tabularToBox(m[1]));
    last = end;
  });
  pushText(text.slice(last));

  // 상자 앞뒤 빈 줄 정리
  return blocks
    .map((b) => (b.kind === "text" ? { ...b, text: b.text.replace(/[ \t]*\n(?:[ \t]*\n)+/g, "\n\n").replace(/^\s*\n|\n\s*$/g, "") } : b))
    .filter((b) => b.kind !== "text" || b.text.trim() !== "");
}
