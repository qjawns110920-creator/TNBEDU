// 그래프 그리기용 식 계산기: "x^2-4x+3", "2sin(x)", "sqrt(x+1)", "|x-1|", "log(x)/log(2)" 같은 식을
// 안전하게 읽어 x 값에 대한 함수로 만든다(eval 안 씀). 못 읽으면 null.
//  - 곱셈 기호 생략(2x, 3(x+1), x(x-1), 2sqrt(x)) 허용
//  - 함수: sqrt abs sin cos tan exp ln log(=ln) log2 log10, 상수 pi e
//  - |…| 절댓값, ^ 거듭제곱(오른쪽부터), 단항 마이너스

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };
type Fn = (x: number) => number;

const FUNCS: Record<string, (a: number) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp,
  ln: Math.log, log: Math.log, log2: Math.log2, log10: Math.log10,
};

function tokenize(src: string): Tok[] | null {
  const s = src
    .replace(/\\left|\\right/g, "")
    .replace(/\\cdot|\\times|×|·/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/\\pi|π/g, "pi")
    .replace(/\\sqrt/g, "sqrt")
    .replace(/\\(sin|cos|tan|ln|log|exp)/g, "$1")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "(($1)/($2))")
    .replace(/[{}]/g, (c) => (c === "{" ? "(" : ")"))
    .replace(/²/g, "^2")
    .replace(/³/g, "^3");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^\d+(?:\.\d+)?|^\.\d+/.exec(s.slice(i));
    if (num) { out.push({ t: "num", v: Number(num[0]) }); i += num[0].length; continue; }
    const id = /^(?:sqrt|abs|sin|cos|tan|exp|ln|log2|log10|log|pi|[a-z])/.exec(s.slice(i));
    if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
    if ("+-*/^()|".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    return null;
  }
  return out;
}

// 재귀 하강: expr = term (('+'|'-') term)* ; term = unary (('*'|'/'|곱 생략) unary)* ; unary = '-' unary | power ; power = atom ('^' unary)?
export function compileExpr(src: string, variable = "x"): Fn | null {
  if (!src || src.length > 300) return null;
  const parsed = tokenize(src);
  if (!parsed || !parsed.length) return null;
  const toks: Tok[] = parsed;
  let p = 0;
  let absDepth = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && (peek() as { v: string }).v === v;

  function expr(): Fn | null {
    let left = term();
    while (left && (isOp("+") || isOp("-"))) {
      const op = (toks[p++] as { v: string }).v;
      const right = term();
      if (!right) return null;
      const l = left;
      left = op === "+" ? (x) => l(x) + right(x) : (x) => l(x) - right(x);
    }
    return left;
  }
  function startsAtom(): boolean {
    const t = peek();
    if (!t) return false;
    if (t.t !== "op") return true;
    return t.v === "(" || (t.v === "|" && absDepth === 0);
  }
  function term(): Fn | null {
    let left = unary();
    while (left) {
      if (isOp("*") || isOp("/")) {
        const op = (toks[p++] as { v: string }).v;
        const right = unary();
        if (!right) return null;
        const l = left;
        left = op === "*" ? (x) => l(x) * right(x) : (x) => l(x) / right(x);
      } else if (startsAtom()) {
        const right = power();
        if (!right) return null;
        const l = left;
        left = (x) => l(x) * right(x);
      } else break;
    }
    return left;
  }
  function unary(): Fn | null {
    if (isOp("-")) { p++; const a = unary(); return a ? (x) => -a(x) : null; }
    if (isOp("+")) { p++; return unary(); }
    return power();
  }
  function power(): Fn | null {
    const base = atom();
    if (!base) return null;
    if (isOp("^")) {
      p++;
      const ex = unary();
      if (!ex) return null;
      return (x) => Math.pow(base(x), ex(x));
    }
    return base;
  }
  function atom(): Fn | null {
    const t = toks[p++];
    if (!t) return null;
    if (t.t === "num") return () => t.v;
    if (t.t === "id") {
      if (t.v === variable) return (x) => x;
      if (t.v === "pi") return () => Math.PI;
      if (t.v === "e") return () => Math.E;
      const f = FUNCS[t.v];
      if (f) {
        const arg = isOp("(") || isOp("|") ? atom() : power(); // sin(x), sqrt x
        return arg ? (x) => f(arg(x)) : null;
      }
      return null; // 모르는 문자
    }
    if (t.v === "(") {
      const inner = expr();
      if (!inner || !isOp(")")) return null;
      p++;
      return inner;
    }
    if (t.v === "|") {
      absDepth++;
      const inner = expr();
      absDepth--;
      if (!inner || !isOp("|")) return null;
      p++;
      return (x) => Math.abs(inner(x));
    }
    return null;
  }

  const f = expr();
  if (!f || p !== toks.length) return null;
  return f;
}
