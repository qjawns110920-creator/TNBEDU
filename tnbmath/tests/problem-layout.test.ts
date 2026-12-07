import { describe, expect, it } from "vitest";
import { layoutProblemText } from "@/lib/problem-layout";
import { layoutProblemText as studentLayout } from "../../tnbmath-student/src/lib/problem-layout";

// 2026-12-03 운영에서 실제로 나온 AI 인식 결과(2009 9월 고1 명제 문제)
const REAL =
  "전체집합 $U$에 대하여 세 조건 $p, q, r$의 진리집합을 각각 $P, Q, R$라 하자. 명제 $p \\to q$, $\\sim p \\to q$, $\\sim p \\to r$가 참일 때, \\langle보기\\rangle에서 옳은 것만을 있는 대로 고른 것은?\n\n" +
  "\\begin{tabular}{|l|}\\hline \\text{〈보기〉} \\\\ ㄱ. $Q-R^{C}=R$ \\\\ ㄴ. $P-R=\\varnothing$ \\\\ ㄷ. $Q-P\\subset R$ \\\\ \\hline \\end{tabular}\n\n" +
  "① ㄱ ② ㄷ ③ ㄱ, ㄷ\n④ ㄴ, ㄷ ⑤ ㄱ, ㄴ, ㄷ";

describe("문제 본문 배치(<보기> 상자)", () => {
  it("실제 인식 결과: tabular를 <보기> 상자로, \\langle을 꺾쇠로", () => {
    const b = layoutProblemText(REAL);
    expect(b.map((x) => x.kind)).toEqual(["text", "box", "text"]);
    const first = b[0] as { text: string };
    expect(first.text).toContain("〈보기〉에서");
    expect(first.text).not.toContain("\\langle");
    expect(b[1]).toEqual({
      kind: "box",
      title: "보기",
      lines: ["ㄱ. $Q-R^{C}=R$", "ㄴ. $P-R=\\varnothing$", "ㄷ. $Q-P\\subset R$"],
    });
    expect((b[2] as { text: string }).text).toBe("① ㄱ ② ㄷ ③ ㄱ, ㄷ\n④ ㄴ, ㄷ ⑤ ㄱ, ㄴ, ㄷ");
  });

  it("새 규칙 형식: <보기> 줄 + ㄱㄴㄷ 줄을 상자로", () => {
    const b = layoutProblemText("다음 중 옳은 것은?\n<보기>\nㄱ. $a>0$\nㄴ. $b<0$\n① ㄱ ② ㄴ");
    expect(b).toEqual([
      { kind: "text", text: "다음 중 옳은 것은?" },
      { kind: "box", title: "보기", lines: ["ㄱ. $a>0$", "ㄴ. $b<0$"] },
      { kind: "text", text: "① ㄱ ② ㄴ" },
    ]);
  });

  it("$$로 감싼 표, 수식 표시 없는 줄도 처리", () => {
    const b = layoutProblemText("$$\\begin{tabular}{|c|}\\hline <보기> \\\\ ㄱ. x^2 \\geq 0 \\\\ \\hline\\end{tabular}$$");
    expect(b).toEqual([{ kind: "box", title: "보기", lines: ["ㄱ. $x^2 \\geq 0$"] }]);
  });

  it("앞 수식의 $를 표 감싸개로 잘못 떼지 않는다", () => {
    const b = layoutProblemText("값 $x$ \\begin{tabular}{l}ㄱ. $1$\\end{tabular} 그리고 $y$");
    expect(b[0]).toEqual({ kind: "text", text: "값 $x$ " });
    expect(b[2]).toEqual({ kind: "text", text: " 그리고 $y$" });
  });

  it("<보기>가 없는 보통 문제는 그대로", () => {
    expect(layoutProblemText("$x^2=4$일 때 $x$의 값은?")).toEqual([{ kind: "text", text: "$x^2=4$일 때 $x$의 값은?" }]);
    // 수식 안의 \langle은 KaTeX가 그리므로 건드리지 않는다
    expect(layoutProblemText("$\\langle a \\rangle$")).toEqual([{ kind: "text", text: "$\\langle a \\rangle$" }]);
  });

  it("실제 인식 결과 2: \\begin{center}\\textbf{〈보 기〉} + 한 줄에 ㄱㄴㄷ", () => {
    const t =
      "전체집합 $U$의 공집합이 아닌 세 부분집합 $P, Q, R$가 각각 세 조건 $p, q, r$의 진리집합이라 하자. $P \\cap Q = P$, $R^C \\cup Q = U$일 때, 참인 명제만을 \\langle보기\\rangle에서 있는 대로 고른 것은?\n\n" +
      "\\begin{center}\\textbf{〈보 기〉}\\end{center}\n\nㄱ. $p \\to q$ \\qquad ㄴ. $r \\to q$ \\qquad ㄷ. $p \\to \\sim r$\n\n" +
      "① ㄱ \\qquad ② ㄷ \\qquad ③ ㄱ, ㄴ\n\n④ ㄴ, ㄷ \\qquad ⑤ ㄱ, ㄴ, ㄷ";
    const b = layoutProblemText(t);
    expect(b.map((x) => x.kind)).toEqual(["text", "box", "text"]);
    expect((b[0] as { text: string }).text).toMatch(/〈보기〉에서 있는 대로 고른 것은\?$/);
    const box = b[1] as { title: string; lines: string[] };
    expect(box.title).toBe("보기");
    expect(box.lines.map((l) => l.replace(/\s+/g, " "))).toEqual(["ㄱ. $p \\to q$ ㄴ. $r \\to q$ ㄷ. $p \\to \\sim r$"]);
    const choices = (b[2] as { text: string }).text;
    expect(choices).not.toMatch(/\\/);
    expect(choices).toContain("① ㄱ");
  });

  it("수식 밖 명령: 꾸밈은 글자만, 기호는 글자로, 범위 물결표는 그대로", () => {
    expect(layoutProblemText("\\textbf{굵게} \\underline{밑줄} 3~5쪽, 명제 p \\to q")).toEqual([
      // 수식 기호가 있는 덩어리는 이제 수식으로 감싼다(예전에는 기호만 글자로 바꿨음)
      { kind: "text", text: "굵게 밑줄 3~5쪽, 명제 $p \\to q$" },
    ]);
  });

  it("학생 앱 사본과 결과가 같다", () => {
    expect(studentLayout(REAL)).toEqual(layoutProblemText(REAL));
  });
});
