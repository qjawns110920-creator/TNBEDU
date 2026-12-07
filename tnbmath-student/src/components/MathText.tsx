import katex from "katex";
import "katex/dist/katex.min.css";
import { katexReady, layoutProblemText } from "../lib/problem-layout";

// $...$ (인라인) / $$...$$ (블록) 수식을 KaTeX로 렌더. 나머지는 텍스트(줄바꿈 유지).
// 관리자 앱(tnbmath)의 MathText와 같은 규칙.
function renderSegment(seg: string, display: boolean): string {
  try {
    return katex.renderToString(katexReady(seg), { displayMode: display, throwOnError: false });
  } catch {
    return seg;
  }
}

// 수식 한 덩어리(보통 글 + $...$)를 그린다.
function Inline({ text }: { text: string }) {
  const parts: { html?: string; text?: string }[] = [];
  const regex = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    if (m[1] !== undefined) parts.push({ html: renderSegment(m[1], true) });
    else parts.push({ html: renderSegment(m[2], false) });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return (
    <>
      {parts.map((p, i) =>
        p.html !== undefined ? (
          <span key={i} dangerouslySetInnerHTML={{ __html: p.html }} />
        ) : (
          <span key={i} className="whitespace-pre-wrap">
            {p.text}
          </span>
        )
      )}
    </>
  );
}

// <보기> 상자는 테두리 있는 칸으로 그린다(시험지 모양). 인쇄에서도 같은 모양.
export default function MathText({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  const blocks = layoutProblemText(text);
  return (
    <span className={className}>
      {blocks.map((b, i) =>
        b.kind === "text" ? (
          <Inline key={i} text={b.text} />
        ) : (
          <span key={i} className="block my-2 border border-gray-500 rounded-sm px-3 pt-1 pb-2 break-inside-avoid">
            <span className="block text-center text-sm font-semibold mb-1">〈{b.title}〉</span>
            {b.lines.map((line, j) => (
              <span key={j} className="block pl-1 leading-relaxed">
                <Inline text={line} />
              </span>
            ))}
          </span>
        )
      )}
    </span>
  );
}
