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

// \text{...} 껍질 벗기기(중첩 없는 경우)
function unwrapText(s: string): string {
  return s.replace(/\\(?:text|textrm|mathrm)\s*\{([^{}]*)\}/g, "$1");
}

// 수식 밖에 남은 꺾쇠·공백 명령을 글자로 바꾼다.
function cleanPlain(s: string): string {
  return unwrapText(s)
    .replace(/\\langle\s*/g, "〈")
    .replace(/\s*\\rangle/g, "〉")
    .replace(/\\(?:quad|qquad)\b/g, " ")
    .replace(/\\hline\b/g, "");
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

export function layoutProblemText(text: string): LayoutBlock[] {
  if (!text) return [];
  const blocks: LayoutBlock[] = [];
  const pushText = (t: string) => {
    const cleaned = mapOutsideMath(t, cleanPlain);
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
    .map((b) => (b.kind === "text" ? { ...b, text: b.text.replace(/^\n+|\n+$/g, "") } : b))
    .filter((b) => b.kind !== "text" || b.text.trim() !== "");
}
