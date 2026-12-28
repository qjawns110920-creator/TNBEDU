// 학생 앱(tnbmath-student/src/lib/math-preview.ts)과 같은 코드. 한쪽을 고치면 다른 쪽도 고친다(테스트가 둘 다 확인).
// 학생이 친 답(2√3, 1/2, x^2, π …)을 수식(LaTeX)으로 바꿔 미리 보여 준다. 채점은 서버가 따로 한다.

// 한 덩어리: 숫자·문자·√덩어리·괄호 묶음
// 한 덩어리 뒤에 지수가 붙어도 한 덩어리로 본다: x^2/y^2 → \frac{x^2}{y^2} (x^\frac{2}{y}^2로 깨지지 않게)
const ATOM = String.raw`(?:(?:\d+(?:\.\d+)?|[a-zA-Zπ]|\\sqrt\{[^{}]*\}|\([^()]*\))(?:\^(?:\d+|[a-zA-Z]|\([^()]*\)))?)`;

function unwrap(s: string): string {
  return s.startsWith("(") && s.endsWith(")") ? s.slice(1, -1) : s;
}

export function toLatexPreview(raw: string): string {
  let s = raw.trim();
  if (!s) return "";
  s = s
    .replace(/[−–—]/g, "-")
    .replace(/<=/g, "≤")
    .replace(/>=/g, "≥")
    .replace(/루트/g, "√")
    .replace(/파이/g, "π");
  // 고등 함수: sin x → \sin x, log₂8 → \log_{2}8, log_(a)b → \log_{a}b
  const SUB = "₀₁₂₃₄₅₆₇₈₉";
  s = s
    .replace(/(sin|cos|tan|sec|csc|cot|ln|log|lim)/g, "\\$1 ")
    .replace(/\\log ([₀-₉]+)/g, (_m, d: string) => `\\log_{${[...d].map((c) => SUB.indexOf(c)).join("")}} `)
    .replace(/\\log _\(([^()]*)\)/g, "\\log_{$1} ")
    .replace(/\\log _([0-9a-zA-Z])/g, "\\log_{$1} ");
  // 합·극한의 위아래 글자: Σ(k=1)^(n-1) → \sum_{k=1}^{n-1}, lim(x→0) → \lim_{x→0}
  s = s
    .replace(/Σ\(([^()]*)\)\^\(([^()]*)\)/g, "\\sum_{$1}^{$2} ")
    .replace(/Σ\(([^()]*)\)\^([0-9a-zA-Z])/g, "\\sum_{$1}^{$2} ")
    .replace(/Σ\(([^()]*)\)/g, "\\sum_{$1} ")
    .replace(/\\lim \(([^()]*)\)/g, "\\lim_{$1} ");
  // √(…) / √3 / √x → \sqrt{…}
  s = s.replace(/√\(([^()]*)\)/g, "\\sqrt{$1}").replace(/√(\d+(?:\.\d+)?|[a-zA-Zπ])/g, "\\sqrt{$1}");
  // a/b → \frac{a}{b} (한 덩어리끼리)
  const frac = new RegExp(`(${ATOM})\\/(${ATOM})`, "g");
  for (let i = 0; i < 3; i++) s = s.replace(frac, (_m, a: string, b: string) => `\\frac{${unwrap(a)}}{${unwrap(b)}}`);
  // 거듭제곱: x^2, x^(10) → x^{2}
  s = s.replace(/\^\(([^()]*)\)/g, "^{$1}").replace(/\^(-?\d+|[a-zA-Z])/g, "^{$1}");
  s = s
    .replace(/π/g, "\\pi ")
    .replace(/≤/g, "\\le ")
    .replace(/≥/g, "\\ge ")
    .replace(/≠/g, "\\ne ")
    .replace(/∞/g, "\\infty ")
    .replace(/→/g, "\\to ")
    .replace(/∫/g, "\\int ")
    .replace(/Σ/g, "\\sum ")
    .replace(/\*/g, "\\times ")
    .replace(/또는/g, "\\text{ 또는 }");
  return s;
}

// 예전에 저장된 정답 중 글과 수식이 섞인 답은 맨 앞·뒤 $만 떨어져 나가 짝이 깨졌다
// ("정의역 $\{x|x≥2\}$, 치역 $\{y|y≠1\}", "x=2$ 또는 $x=3"). $를 되붙여 수식 조각에 한글이 없는 짝을 찾는다.
function pairDollars(v: string): string {
  const ok = (c: string) => {
    const parts = c.split("$");
    if (parts.length % 2 === 0) return false;
    const edge = (t: string) => t.trim() === "" || /[가-힣]/.test(t);
    return parts.every((p, i) => i % 2 === 0 || (p.trim() !== "" && !/[가-힣]/.test(p))) && edge(parts[0]) && edge(parts[parts.length - 1]);
  };
  return [v, `$${v}$`, `${v}$`, `$${v}`].find(ok) ?? v;
}

// 화면에 보여 줄 답(MathText에 넘길 글): 이미 $수식$이면 그대로, 한글이 섞였으면 글자 그대로
// (한글을 수식 글꼴로 그리면 띄어쓰기가 사라진다), 그 밖에는 수식으로.
export function answerDisplay(v: string): string {
  if (!v) return "";
  if (v.includes("$")) return pairDollars(v);
  // 한글이 섞인 답은 글자로 보인다: 집합 괄호 \{ \}는 그냥 { }로(정의역 {x|x≥2})
  if (/[가-힣ㄱ-ㅎ①-⑳]/.test(v)) return v.replace(/\\([{}])/g, "$1");
  // (1) …(2) … 처럼 소문항이 여럿인 답은 조각마다 수식으로: 한 수식으로 묶으면 띄어쓰기가 사라져 (1)5/6π(2)7/4π로 붙는다
  const parts = v.split(/\s*(?=\(\d\)\s*\S)/).filter((t) => t.trim());
  if (parts.length > 1 && parts.every((t) => /^\(\d\)/.test(t)))
    return parts.map((t) => { const m = t.match(/^\((\d)\)\s*([\s\S]*)$/)!; return `(${m[1]}) ${answerDisplay(m[2].trim())}`; }).join("  ");
  // 끝에 붙은 단위(256/9cm², 64πcm², 30°, 25%)는 수식 밖 글자로: 수식 글꼴로 그리면 cm가 기울어진다
  const u = v.match(/^([0-9.+\-*/()√π\s]*[0-9π)])\s*((?:mm|cm|km|m|kg|g|mL|L)(?:²|³)?|°|%)$/);
  if (u) return `$${toLatexPreview(u[1].trim())}$${u[2]}`;
  // 위 첨자 숫자 묶음은 한꺼번에 지수로: a¹² → a^{12} (한 글자씩 바꾸면 a¹^{2}로 깨진다)
  const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  // 윗줄 글자(X̅, A̅B̅: 표본평균·선분)는 \overline{…}으로 되돌린다(KaTeX가 윗줄 문자를 못 읽음)
  const w = v.replace(/(?:[A-Za-z]\u0305)+/g, (m) => `\\overline{${m.replace(/\u0305/g, "")}}`);
  return `$${toLatexPreview(w.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^(${[...m].map((c) => SUP.indexOf(c)).join("")})`))}$`;
}
