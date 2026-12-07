import { describe, expect, it } from "vitest";
import katex from "katex";
import { fixMathText, katexReady, layoutProblemText } from "@/lib/problem-layout";
import * as student from "../../tnbmath-student/src/lib/problem-layout";

// 화면에 그려질 글(상자 없는 글)만 이어 붙여 본다
const shown = (t: string) =>
  layoutProblemText(t)
    .map((b) => (b.kind === "text" ? b.text : b.lines.join("\n")))
    .join("\n");

// 수식 조각이 KaTeX에서 오류 없이 그려지는지
const renders = (t: string) =>
  [...t.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g)].every((m) => {
    try {
      katex.renderToString(katexReady(m[1] ?? m[2]), { throwOnError: true, strict: "ignore" });
      return true;
    } catch {
      return false;
    }
  });

const CASES = "h(x)=\\begin{cases} x^2 & (x\\ge 0) \\\\ -x & (x<0) \\end{cases}";

describe("$ 없이 저장된 수식 감싸기", () => {
  it("운영에서 본 AI 풀이 정답: cases", () => {
    expect(fixMathText(CASES)).toBe(`$${CASES}$`);
    expect(renders(fixMathText(CASES))).toBe(true);
  });

  it("정답 한 덩어리: 분수·근호·거듭제곱", () => {
    expect(fixMathText("\\frac{3}{2}")).toBe("$\\frac{3}{2}$");
    expect(fixMathText("2\\sqrt{3}")).toBe("$2\\sqrt{3}$");
    expect(fixMathText("x^2+2x")).toBe("$x^2+2x$");
  });

  it("수식 표시가 없는 답은 그대로", () => {
    expect(fixMathText("12")).toBe("12");
    expect(fixMathText("③")).toBe("③");
    expect(fixMathText("x=1 또는 x=3")).toBe("x=1 또는 x=3");
  });

  it("이미 $로 감싼 것은 건드리지 않는다", () => {
    const t = "따라서 $\\frac{1}{2}$이다.";
    expect(fixMathText(t)).toBe(t);
  });

  it("해설 속 한글 사이에 끼인 수식만 감싼다", () => {
    expect(fixMathText("양변을 정리하면 x^2-4x+3=0이므로 x=1 또는 x=3")).toBe(
      "양변을 정리하면 $x^2-4x+3=0$이므로 x=1 또는 x=3"
    );
    expect(fixMathText("따라서 \\frac{a+b}{2}의 값은 6이다.")).toBe("따라서 $\\frac{a+b}{2}$의 값은 6이다.");
  });

  it("앞뒤 쉼표·짝 없는 괄호는 수식 밖으로", () => {
    expect(fixMathText("(단, x^2>0)")).toBe("(단, $x^2>0$)");
  });

  it("\\( \\) · \\[ \\] 표시는 $ · $$로", () => {
    expect(fixMathText("값은 \\(\\sqrt{2}\\)이다.")).toBe("값은 $\\sqrt{2}$이다.");
    expect(fixMathText("\\[x^2=4\\]")).toBe("$$x^2=4$$");
  });

  it("줄마다 따로, 줄바꿈은 지킨다", () => {
    expect(fixMathText("f(x)=x^2\ng(x)=2x+1")).toBe("$f(x)=x^2$\ng(x)=2x+1");
  });

  it("여러 줄에 걸친 cases는 한 덩어리로", () => {
    const t = "f(x)=\\begin{cases} 1 & (x>0) \\\\\n0 & (x\\le 0) \\end{cases}";
    expect(fixMathText(t)).toBe("$f(x)=\\begin{cases} 1 & (x>0) \\\\ 0 & (x\\le 0) \\end{cases}$");
  });

  it("문서 명령(\\langle, \\textbf)은 수식으로 감싸지 않는다", () => {
    expect(fixMathText("\\langle보기\\rangle에서")).toBe("\\langle보기\\rangle에서");
    expect(fixMathText("\\textbf{정답}")).toBe("\\textbf{정답}");
  });

  it("문제 본문 화면에서도 같은 규칙(한글 낀 cases 포함)", () => {
    const t = "함수 f(x)=\\begin{cases} 2x & (x가 짝수) \\\\ x+1 & (x가 홀수) \\end{cases}에 대하여 f(3)의 값은?";
    const out = shown(t);
    expect(out.startsWith("함수 $f(x)=\\begin{cases}")).toBe(true);
    expect(out.endsWith("\\end{cases}$에 대하여 f(3)의 값은?")).toBe(true);
    expect(renders(out)).toBe(true);
  });

  it("학생 앱도 같은 결과", () => {
    for (const t of [CASES, "따라서 \\frac{a+b}{2}의 값은 6이다.", "값은 \\(\\sqrt{2}\\)이다."]) {
      expect(student.fixMathText(t)).toBe(fixMathText(t));
      expect(student.layoutProblemText(t)).toEqual(layoutProblemText(t));
    }
    expect(student.katexReady("x=1 또는 x=3")).toBe(katexReady("x=1 또는 x=3"));
  });
});

describe("수식 속 한글", () => {
  it("\\text{}로 감싸 띄어쓰기를 지킨다", () => {
    expect(katexReady("x=1 또는 x=3")).toBe("x=1 \\text{또는 }x=3");
  });
  it("이미 \\text{} 안이면 그대로", () => {
    expect(katexReady("x\\text{ 또는 }y")).toBe("x\\text{ 또는 }y");
  });
});
