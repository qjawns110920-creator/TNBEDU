// AI가 새로 그린 그림(SVG)을 안전하게 정리·저장하는 도구 모음.
// - AI가 만든 글자는 믿지 않는다: 허용 목록에 있는 도형·글자 태그와 속성만 남기고 새로 조립한다.
//   (script·style·foreignObject·이벤트 속성(onclick 등)·바깥 주소 링크는 모두 버린다)
// - 원본 그림(figureImageId)은 그대로 두고, 선생님이 "새 그림 쓰기"를 켰을 때만 새 그림을 쓴다.

export const SVG_MAX_BYTES = 300_000;

const ELEMENTS = new Set([
  "svg", "g", "defs", "marker", "line", "polyline", "polygon", "path", "circle", "ellipse", "rect", "text", "tspan",
]);

const ATTRS = new Set([
  "viewBox", "width", "height", "xmlns", "preserveAspectRatio",
  "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "d", "points", "dx", "dy",
  "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap",
  "stroke-linejoin", "stroke-opacity", "opacity", "transform", "paint-order",
  "font-size", "font-family", "font-style", "font-weight", "text-anchor", "dominant-baseline", "baseline-shift",
  "id", "marker-start", "marker-mid", "marker-end", "markerWidth", "markerHeight", "refX", "refY", "orient", "markerUnits",
]);

// 속성 값 검사: url(#이름) 말고 바깥을 가리키는 값, 꺾쇠·따옴표·자바스크립트는 거부
function safeValue(name: string, v: string): boolean {
  if (/[<>"`]/.test(v) || /javascript:|data:|expression\(/i.test(v)) return false;
  if (/url\(/i.test(v) && !/^url\(#[\w-]+\)$/.test(v.trim())) return false;
  if (name === "id" && !/^[\w-]+$/.test(v)) return false;
  return v.length <= 20_000;
}

const escText = (s: string) => s.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => s.replace(/&(?!(?:amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);)/g, "&amp;");

// AI 답에서 <svg ...>...</svg>를 찾아 허용된 것만으로 다시 조립한다. 쓸 수 없으면 null
export function sanitizeSvg(raw: string): string | null {
  if (!raw || raw.length > 1_000_000) return null;
  const start = raw.search(/<svg[\s>]/i);
  const endIdx = raw.lastIndexOf("</svg>");
  if (start < 0 || endIdx < start) return null;
  const src = raw.slice(start, endIdx + 6).replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");

  let out = "";
  const stack: string[] = [];
  let skipDepth = 0; // 허용하지 않는 태그 안쪽(내용까지 버림)
  const TAG_RE = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|<[!?][^>]*>|([^<]+|<)/g; // 마지막 "<"는 태그가 아닌 낱글자(예: a<b)
  for (const m of src.matchAll(TAG_RE)) {
    const [, closing, rawName, attrStr, selfClose, text] = m;
    if (text !== undefined) {
      const parent = stack[stack.length - 1];
      if (!skipDepth && (parent === "text" || parent === "tspan")) out += escText(text);
      continue;
    }
    if (!rawName) continue; // <!DOCTYPE>, <?xml?> 등
    const name = rawName;
    if (!ELEMENTS.has(name)) {
      if (!selfClose) skipDepth += closing ? -1 : 1;
      if (skipDepth < 0) skipDepth = 0;
      continue;
    }
    if (skipDepth) continue;
    if (closing) {
      const i = stack.lastIndexOf(name);
      if (i < 0) continue;
      while (stack.length > i) out += `</${stack.pop()}>`;
      continue;
    }
    if (name === "svg" && stack.length > 0) continue; // 안쪽 svg는 버림(속 내용은 남김)
    if (name !== "svg" && stack.length === 0) continue; // 바깥 svg 밖은 버림
    let attrs = "";
    for (const a of (attrStr ?? "").matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const an = a[1];
      const av = a[2] ?? a[3] ?? "";
      if (!ATTRS.has(an) || !safeValue(an, av)) continue;
      attrs += ` ${an}="${escAttr(av)}"`;
    }
    if (name === "svg") attrs = attrs.replace(/ xmlns="[^"]*"/, "") + ' xmlns="http://www.w3.org/2000/svg"';
    if (selfClose) {
      out += `<${name}${attrs}/>`;
    } else {
      out += `<${name}${attrs}>`;
      stack.push(name);
    }
  }
  while (stack.length) out += `</${stack.pop()}>`;
  if (!out.startsWith("<svg") || !/^<svg[^>]*viewBox="/.test(out)) return null;
  // <img>로 띄울 때 크기가 없으면 300×150으로 작아지므로 viewBox 크기를 width·height로 넣는다
  const size = svgSize(out);
  if (size.width && size.height) {
    out = out.replace(/^<svg([^>]*)>/, (_, a: string) => `<svg${a.replace(/ (?:width|height)="[^"]*"/g, "")} width="${size.width}" height="${size.height}">`);
  }
  if (!/<(line|polyline|polygon|path|circle|ellipse|rect|text)\b/.test(out)) return null; // 아무것도 안 그린 그림
  if (Buffer.byteLength(out, "utf8") > SVG_MAX_BYTES) return null;
  return out;
}

// viewBox의 가로·세로(저장할 때 크기 정보로 쓴다)
export function svgSize(svg: string): { width: number | null; height: number | null } {
  const m = svg.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/);
  if (!m) return { width: null, height: null };
  const w = Math.round(Number(m[1]));
  const h = Math.round(Number(m[2]));
  return { width: w > 0 ? w : null, height: h > 0 ? h : null };
}

// 저장할 수 있는 형태로(정리를 다시 한 번 거친다: 브라우저가 보낸 값도 믿지 않음)
export function svgToStoredImage(raw: string): { data: Uint8Array<ArrayBuffer>; mime: string; width: number | null; height: number | null } | null {
  const svg = sanitizeSvg(raw);
  if (!svg) return null;
  const data = new Uint8Array(Buffer.from(svg, "utf8"));
  return { data, mime: "image/svg+xml", ...svgSize(svg) };
}

// 학습지·학생 앱에 실제로 쓸 그림: 선생님이 "새 그림 쓰기"를 켰고 새 그림이 있으면 새 그림, 아니면 원본
export function effectiveFigureId(p: {
  figureImageId?: string | null;
  figureRedrawImageId?: string | null;
  useFigureRedraw?: boolean | null;
}): string | null {
  return p.useFigureRedraw && p.figureRedrawImageId ? p.figureRedrawImageId : (p.figureImageId ?? null);
}
