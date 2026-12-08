// 주관식 답 채점(순수 함수, AI 없음): 표기가 달라도 같은 값이면 정답.
// - 수: 정수·소수·분수·음수, 근호(√)·π  예) 1/2 = 0.5 = 2/4, 2√3 = √12
// - 여러 답: "2, 3" = "3 또는 2" = "x=2 또는 x=3" (순서 무관)
// - 범위: "x>3" = "3<x", "1≤x<5", "x<1 또는 x>3"
// - 식: x^2+2x = x(x+2)  (여러 값을 넣어 보고 모두 같으면 같은 식)
// 해석할 수 없는 답은 틀렸다고 하지 않고 "review"(선생님 확인)로 보낸다.

export type FreeGrade = "correct" | "wrong" | "review";

// ───────── 글자 정리 ─────────

// cm^(2)는 채점 정리(normalizeExpr)가 cm²를 바꾼 모양
const UNIT_SUFFIX = /((?:mm|cm|km|m)(?:\^\(?[23]\)?|[²³])|mm|cm|km|m|kg|g|l|ml|°|도|개|명|원|번|점|가지|cm\s*)$/i;

// LaTeX·전각 문자·여러 기호를 계산할 수 있는 형태로
// 정답에 섞인 글자용 LaTeX를 걷어 낸다: 250\text{m} → 250m, 60\,\mathrm{cm}^2 → 60cm², 30^\circ → 30°, $…$ 벗김.
// 분수·루트 같은 수식 명령은 그대로 둔다(채점이 읽음). 정답을 넣을 때와 채점할 때 모두 쓴다.
export function plainAnswer(raw: string): string {
  let s = (raw ?? "").trim().replace(/^\$+|\$+$/g, "").trim();
  // \pi\text{cm} → "\pi cm"(걷어 낸 뒤 \picm로 붙어 깨지지 않게)
  s = s.replace(/(\\[a-zA-Z]+)\s*(?=\\(?:text|mathrm|textrm|rm|mbox|operatorname)\s*\{)/g, "$1 ");
  for (let i = 0; i < 3; i++) s = s.replace(/\\(?:text|mathrm|textrm|rm|mbox|operatorname)\s*\{([^{}]*)\}/g, "$1");
  s = s
    .replace(/\^\s*\{?\\circ\}?/g, "°")
    .replace(/\\circ/g, "°")
    .replace(/\\%/g, "%")
    .replace(/\\(?:,|;|:|!| |quad|qquad)/g, " ")
    .replace(/~/g, " ")
    // 단위의 제곱·세제곱: cm^2, m^{3} → cm², m³ (글자 바로 뒤만. x^2 같은 식은 그대로)
    .replace(/([a-zA-Z]{1,3})\^\{?([23])\}?(?![0-9])/g, (m, u: string, e: string) => (/^(mm|cm|m|km|a|ha)$/.test(u) ? u + (e === "2" ? "²" : "³") : m))
    .replace(/\s+/g, " ")
    .trim();
  // 숫자와 단위 사이 빈칸 정리: "250 m" → "250m"
  return s.replace(/(\d)\s+(mm|cm|km|m|kg|g|mL|L|°|%|원|개|명|번|cm²|m²|cm³|m³)(?![a-zA-Z])/g, "$1$2");
}

// 입력 칸·저장용 정답: 분수는 \frac{8}{3} 표기 그대로(8/3로 쳐도 \frac로), 나머지는 손으로 치는 모양.
// \frac{256}{9}\text{cm}^2 → \frac{256}{9}cm², 64\pi\text{cm}^2 → 64πcm², 2\sqrt{3} → 2√3, x^{2} → x².
// 객관식 ①~⑤·한글 답은 그대로. 바꿀 수 없는 수식(\begin{cases} 등)은 명령을 남긴다.
const SYMBOL: Record<string, string> = {
  pi: "π", theta: "θ", alpha: "α", beta: "β", infty: "∞", times: "×", div: "÷", cdot: "×", pm: "±",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", angle: "∠", triangle: "△", circ: "°",
};
const SUPER = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const UNIT_TAIL = /^(mm|cm|km|m|kg|g|mL|L)$/;
export function answerText(raw: string): string {
  let s = plainAnswer(raw ?? "");
  if (/\\begin/.test(s)) return s;
  // 분수는 원장님이 쓰던 표기(\frac{8}{3})로 둔다: 먼저 따로 떼어 두고 나머지만 정리한 뒤 되돌린다
  const fracs: string[] = [];
  const keep = (a: string, b: string) => {
    fracs.push(`\\frac{${a.trim()}}{${b.trim()}}`);
    return `\u0000${fracs.length - 1}\u0000`;
  };
  const FRAC = /\\[dt]?frac\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
  s = s.replace(FRAC, (_m, a: string, b: string) => keep(a, b));
  // 손으로 친 숫자 분수(8/3)도 같은 표기로
  s = s.replace(/(?<![\d.)\]}a-zA-Z/])(\d+)\/(\d+)(?![\d.(/])/g, (_m, a: string, b: string) => keep(a, b));
  if (/[\\^{}]/.test(s)) {
    s = s.replace(/\\(?:left|right|displaystyle)/g, "");
    const simple = (x: string) => /^-?[0-9a-zA-Zπ.√²³]+$/.test(x) || /^\(.*\)$/.test(x);
    for (let i = 0; i < 5; i++) {
      s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_m, a: string) => (simple(a.trim()) && !a.includes("√") ? `√${a.trim()}` : `√(${a.trim()})`));
    }
    s = s.replace(/\\sqrt\s*(\d+)/g, "√$1");
    // \pi, \times … → 기호. 예전에 깨져 저장된 \picm 도 π + cm 로 살린다
    s = s.replace(/\\([a-zA-Z]+)/g, (m, c: string) => {
      if (SYMBOL[c]) return SYMBOL[c];
      const k = Object.keys(SYMBOL).find((key) => c.startsWith(key) && UNIT_TAIL.test(c.slice(key.length)));
      return k ? SYMBOL[k] + c.slice(k.length) : m;
    });
    // 거듭제곱 숫자: x^{2}, cm^2, 5^3 → x², cm², 5³
    s = s.replace(/\^\{?(\d{1,2})\}?(?![0-9])/g, (_m, d: string) => [...d].map((c) => SUPER[Number(c)]).join(""));
    if (!s.includes("\\")) s = s.replace(/\{([^{}]*)\}/g, "$1");
  }
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => fracs[Number(i)]);
  return s
    .replace(/\s+/g, " ")
    .replace(/([\dπ)}])\s+(mm|cm|km|m|kg|g|mL|L)(?=[²³]?(?![a-zA-Z]))/g, "$1$2")
    .trim();
}

// 화면용: 분수 \frac{8}{3}를 8/3로(학생 답 미리보기와 같은 규칙으로 다시 수식이 된다). 못 바꾸면 그대로
export function fracToSlash(s: string): string {
  const simple = (x: string) => /^-?[0-9a-zA-Zπ.√²³]+$/.test(x) || /^\(.*\)$/.test(x);
  for (let i = 0; i < 3; i++) {
    s = s.replace(/\\[dt]?frac\s*\{([^{}\\]*)\}\s*\{([^{}\\]*)\}/g, (_m, a: string, b: string) => {
      const [x, y] = [a.trim(), b.trim()];
      return `${simple(x) ? x : `(${x})`}/${simple(y) ? y : `(${y})`}`;
    });
  }
  return s;
}

export function normalizeExpr(raw: string): string {
  // 위첨자(x², x³)는 NFKC 정리 전에 ^로 바꾼다(NFKC는 ²를 그냥 2로 바꿔 x2 = 2x가 되어 버린다)
  const SUP: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
  let s = raw
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^(${[...m].map((c) => SUP[c]).join("")})`)
    .normalize("NFKC")
    .trim();
  s = s.replace(/^\$+|\$+$/g, "");
  s = plainAnswer(s); // \text{m}·\mathrm{cm} 같은 글자용 명령 걷어 내기
  // LaTeX → 일반 기호
  for (let i = 0; i < 5; i++) {
    s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "(($1)/($2))");
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)");
  }
  s = s
    .replace(/\\sqrt\s*(\d+)/g, "√$1")
    .replace(/\\pi/g, "π")
    .replace(/\\(left|right|displaystyle|,|;|!|quad)/g, "")
    .replace(/\\(times|cdot)/g, "*")
    .replace(/\\div/g, "/")
    .replace(/\\(le|leq)\b/g, "≤")
    .replace(/\\(ge|geq)\b/g, "≥")
    .replace(/\\(ne|neq)\b/g, "≠")
    .replace(/\^\{([^{}]*)\}/g, "^($1)")
    .replace(/[{}]/g, (c) => (c === "{" ? "(" : ")"));
  s = s
    .replace(/[−–—]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/<=|=</g, "≤")
    .replace(/>=|=>/g, "≥")
    .replace(/루트/g, "√")
    .replace(/파이/g, "π")
    .replace(/sqrt/gi, "√")
    .replace(/pi/gi, "π")
    .replace(/\s+/g, "");
  return s;
}

// ───────── 식 계산 ─────────

type Tok = { t: "num"; v: number } | { t: "var"; v: string } | { t: "op"; v: string } | { t: "pi" } | { t: "sqrt" };

function tokenize(s: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)/);
      if (!m) return null;
      out.push({ t: "num", v: Number(m[1]) });
      i += m[1].length;
    } else if (/[a-zA-Z]/.test(c)) {
      out.push({ t: "var", v: c.toLowerCase() });
      i++;
    } else if (c === "π") {
      out.push({ t: "pi" });
      i++;
    } else if (c === "√") {
      out.push({ t: "sqrt" });
      i++;
    } else if ("+-*/^()".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
    } else {
      return null;
    }
  }
  // 곱하기 생략 채우기: 2x, x(x+1), 2√3, 3π, )(, )x
  const res: Tok[] = [];
  for (const tk of out) {
    const prev = res[res.length - 1];
    const prevEnds = prev && (prev.t === "num" || prev.t === "var" || prev.t === "pi" || (prev.t === "op" && prev.v === ")"));
    const curStarts = tk.t === "num" || tk.t === "var" || tk.t === "pi" || tk.t === "sqrt" || (tk.t === "op" && tk.v === "(");
    if (prevEnds && curStarts && !(prev.t === "num" && tk.t === "num")) res.push({ t: "op", v: "*" });
    res.push(tk);
  }
  return res;
}

type Node = { k: "num"; v: number } | { k: "var"; v: string } | { k: "neg"; a: Node } | { k: "sqrt"; a: Node } | { k: "bin"; op: string; a: Node; b: Node };

// 재귀 하강 파서: 식 := 항 (+|- 항)*, 항 := 거듭 (*|/ 거듭)*, 거듭 := 단항 (^ 단항)?
function parse(tokens: Tok[]): Node | null {
  let p = 0;
  const peek = () => tokens[p];
  const isOp = (v: string) => peek()?.t === "op" && (peek() as { v: string }).v === v;

  function expr(): Node | null {
    let left = term();
    while (left && (isOp("+") || isOp("-"))) {
      const op = (tokens[p++] as { v: string }).v;
      const right = term();
      if (!right) return null;
      left = { k: "bin", op, a: left, b: right };
    }
    return left;
  }
  function term(): Node | null {
    let left = power();
    while (left && (isOp("*") || isOp("/"))) {
      const op = (tokens[p++] as { v: string }).v;
      const right = power();
      if (!right) return null;
      left = { k: "bin", op, a: left, b: right };
    }
    return left;
  }
  function power(): Node | null {
    const base = unary();
    if (base && isOp("^")) {
      p++;
      const exp = unary();
      if (!exp) return null;
      return { k: "bin", op: "^", a: base, b: exp };
    }
    return base;
  }
  function unary(): Node | null {
    if (isOp("-")) {
      p++;
      const a = unary();
      return a ? { k: "neg", a } : null;
    }
    if (isOp("+")) {
      p++;
      return unary();
    }
    return atom();
  }
  function atom(): Node | null {
    const tk = tokens[p];
    if (!tk) return null;
    if (tk.t === "num") {
      p++;
      return { k: "num", v: tk.v };
    }
    if (tk.t === "pi") {
      p++;
      return { k: "num", v: Math.PI };
    }
    if (tk.t === "var") {
      p++;
      return { k: "var", v: tk.v };
    }
    if (tk.t === "sqrt") {
      p++;
      // √ 다음 한 덩어리: 숫자·문자·괄호(거듭제곱은 √ 밖: √3^2 = (√3)^2)
      const a = atom();
      return a ? { k: "sqrt", a } : null;
    }
    if (tk.t === "op" && tk.v === "(") {
      p++;
      const e = expr();
      if (!e || !isOp(")")) return null;
      p++;
      return e;
    }
    return null;
  }
  const n = expr();
  return n && p === tokens.length ? n : null;
}

function evalNode(n: Node, env: Record<string, number>): number {
  switch (n.k) {
    case "num":
      return n.v;
    case "var":
      return env[n.v] ?? NaN;
    case "neg":
      return -evalNode(n.a, env);
    case "sqrt": {
      const v = evalNode(n.a, env);
      return v < 0 ? NaN : Math.sqrt(v);
    }
    case "bin": {
      const a = evalNode(n.a, env);
      const b = evalNode(n.b, env);
      if (n.op === "+") return a + b;
      if (n.op === "-") return a - b;
      if (n.op === "*") return a * b;
      if (n.op === "/") return b === 0 ? NaN : a / b;
      return Math.pow(a, b);
    }
  }
}

function varsOf(n: Node, set = new Set<string>()): Set<string> {
  if (n.k === "var") set.add(n.v);
  else if (n.k === "neg" || n.k === "sqrt") varsOf(n.a, set);
  else if (n.k === "bin") {
    varsOf(n.a, set);
    varsOf(n.b, set);
  }
  return set;
}

export interface ParsedExpr {
  node: Node;
  vars: string[];
}

export function parseExpr(s: string): ParsedExpr | null {
  if (!s) return null;
  const toks = tokenize(s);
  if (!toks || toks.length === 0) return null;
  const node = parse(toks);
  if (!node) return null;
  return { node, vars: [...varsOf(node)].sort() };
}

function close(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

// 두 식이 같은지: 문자가 없으면 값 비교, 있으면 정해진 여러 점에서 값 비교
export function sameExpr(a: ParsedExpr, b: ParsedExpr): boolean | null {
  const vars = [...new Set([...a.vars, ...b.vars])];
  if (vars.length === 0) return close(evalNode(a.node, {}), evalNode(b.node, {}));
  if (a.vars.join() !== b.vars.join()) return false;
  // 같은 결과가 나오도록 정해 둔 값들(정수·분수·음수 섞어서)
  const samples = [0.37, 1.91, -2.43, 3.17, -0.61, 2.71, 5.13];
  let checked = 0;
  for (let i = 0; i < samples.length; i++) {
    const env: Record<string, number> = {};
    vars.forEach((v, j) => (env[v] = samples[(i + j * 3) % samples.length] + j * 0.29));
    const x = evalNode(a.node, env);
    const y = evalNode(b.node, env);
    if (!Number.isFinite(x) && !Number.isFinite(y)) continue;
    if (!close(x, y)) return false;
    checked++;
  }
  return checked >= 3 ? true : null;
}

// ───────── 범위(부등식) ─────────

interface Interval {
  lo: number;
  hi: number;
  loIn: boolean;
  hiIn: boolean;
}

// "1≤x<5", "x>3", "3<x", "x≠2" 하나를 구간(들)로
function parseInequality(s: string): Interval[] | null {
  const parts = s.split(/(≤|≥|<|>|≠)/).filter((x) => x !== "");
  if (parts.length !== 3 && parts.length !== 5) return null;
  const isVar = (x: string) => /^[a-z]$/i.test(x);
  const num = (x: string): number | null => {
    const e = parseExpr(x);
    if (!e || e.vars.length) return null;
    const v = evalNode(e.node, {});
    return Number.isFinite(v) ? v : null;
  };
  if (parts.length === 3) {
    let [l, op, r] = parts;
    if (isVar(r) && !isVar(l)) {
      // 3<x → x>3
      const flip: Record<string, string> = { "<": ">", ">": "<", "≤": "≥", "≥": "≤", "≠": "≠" };
      [l, r] = [r, l];
      op = flip[op];
    }
    if (!isVar(l)) return null;
    const v = num(r);
    if (v == null) return null;
    if (op === ">") return [{ lo: v, hi: Infinity, loIn: false, hiIn: false }];
    if (op === "≥") return [{ lo: v, hi: Infinity, loIn: true, hiIn: false }];
    if (op === "<") return [{ lo: -Infinity, hi: v, loIn: false, hiIn: false }];
    if (op === "≤") return [{ lo: -Infinity, hi: v, loIn: false, hiIn: true }];
    return [
      { lo: -Infinity, hi: v, loIn: false, hiIn: false },
      { lo: v, hi: Infinity, loIn: false, hiIn: false },
    ];
  }
  // a < x < b (또는 b > x > a)
  const [a, op1, x, op2, b] = parts;
  if (!isVar(x)) return null;
  const va = num(a);
  const vb = num(b);
  if (va == null || vb == null) return null;
  const up = (op: string) => op === "<" || op === "≤";
  if (up(op1) && up(op2)) return [{ lo: va, hi: vb, loIn: op1 === "≤", hiIn: op2 === "≤" }];
  if (!up(op1) && !up(op2) && op1 !== "≠" && op2 !== "≠") return [{ lo: vb, hi: va, loIn: op2 === "≥", hiIn: op1 === "≥" }];
  return null;
}

function sameIntervals(a: Interval[], b: Interval[]): boolean {
  const key = (i: Interval) => `${i.lo}|${i.hi}|${i.loIn}|${i.hiIn}`;
  const ka = a.map(key).sort();
  const kb = b.map(key).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i]);
}

// ───────── 답 하나를 해석 ─────────

type Parsed = { kind: "expr"; e: ParsedExpr } | { kind: "range"; r: Interval[] };

// "x=2" → 2 (왼쪽이 문자 하나면 오른쪽만 본다)
function stripAssign(s: string): string {
  const m = s.match(/^([a-z])=(.+)$/i);
  return m ? m[2] : s;
}

function parseOne(s: string): Parsed | null {
  if (/[<>≤≥≠]/.test(s)) {
    const r = parseInequality(s);
    return r ? { kind: "range", r } : null;
  }
  // 단위가 붙은 답(5cm, 3개): 단위를 뗀 값이 숫자로 읽히면 그것을 쓴다(cm의 c·m을 문자로 읽지 않게)
  const noUnit = s.replace(UNIT_SUFFIX, "");
  if (noUnit !== s && noUnit !== "") {
    const e2 = parseExpr(stripAssign(noUnit));
    if (e2 && e2.vars.length === 0) return { kind: "expr", e: e2 };
  }
  const e = parseExpr(stripAssign(s));
  return e ? { kind: "expr", e } : null;
}

// "2, 3", "2 또는 3", "x<1 또는 x>3" → 조각들
function splitAnswers(s: string): string[] {
  return s
    .split(/또는|혹은|,|，|\bor\b/i)
    .map((x) => x.trim())
    .filter(Boolean);
}

function sameParsed(a: Parsed, b: Parsed): boolean | null {
  if (a.kind !== b.kind) return false;
  if (a.kind === "range" && b.kind === "range") return sameIntervals(a.r, b.r);
  if (a.kind === "expr" && b.kind === "expr") return sameExpr(a.e, b.e);
  return false;
}

// ───────── 채점 ─────────

export function gradeFreeAnswer(studentRaw: string, keyRaw: string): FreeGrade {
  const student = normalizeExpr(studentRaw ?? "");
  const key = normalizeExpr(keyRaw ?? "");
  if (!student) return "wrong";
  if (!key) return "review";
  if (student.toLowerCase() === key.toLowerCase()) return "correct";

  // 순서쌍·좌표 "(1, 2)": 순서까지 같아야 한다
  const tuple = (x: string) => (/^\(.*,.*\)$/.test(x) ? x.slice(1, -1).split(",") : null);
  const kt = tuple(key);
  const st = tuple(student);
  if (kt || st) {
    if (!kt || !st || kt.length !== st.length) return kt && st ? "wrong" : "review";
    let unsureT = false;
    for (let i = 0; i < kt.length; i++) {
      const a = parseOne(kt[i]);
      const c = parseOne(st[i]);
      if (!a) return "review";
      if (!c) return "review";
      const same = sameParsed(a, c);
      if (same === false) return "wrong";
      if (same === null) unsureT = true;
    }
    return unsureT ? "review" : "correct";
  }

  // 범위 여러 개("x<1 또는 x>3")는 구간을 모두 모아 비교
  const kParts = splitAnswers(key).map(normalizeExpr);
  const sParts = splitAnswers(student).map(normalizeExpr);
  const kParsed = kParts.map(parseOne);
  if (kParsed.some((x) => x == null)) return "review"; // 정답키를 해석할 수 없으면 선생님이 본다
  const sParsed = sParts.map(parseOne);
  if (sParsed.some((x) => x == null)) {
    // 숫자·문자가 하나도 없으면(예: "모름") 오답, 그 밖에는 선생님이 본다
    return /[0-9a-zπ√]/i.test(student) ? "review" : "wrong";
  }
  const K = kParsed as Parsed[];
  const S = sParsed as Parsed[];

  const allRange = (xs: Parsed[]) => xs.every((x) => x.kind === "range");
  if (allRange(K) && allRange(S)) {
    const flat = (xs: Parsed[]) => xs.flatMap((x) => (x.kind === "range" ? x.r : []));
    return sameIntervals(flat(K), flat(S)) ? "correct" : "wrong";
  }

  if (K.length !== S.length) return "wrong";
  // 순서와 상관없이 짝 맞추기
  const used = new Set<number>();
  let unsure = false;
  for (const k of K) {
    let found = false;
    for (let j = 0; j < S.length; j++) {
      if (used.has(j)) continue;
      const same = sameParsed(k, S[j]);
      if (same === true) {
        used.add(j);
        found = true;
        break;
      }
      if (same === null) unsure = true;
    }
    if (!found) return unsure ? "review" : "wrong";
  }
  return "correct";
}
