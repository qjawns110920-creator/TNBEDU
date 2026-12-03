import { describe, expect, it } from "vitest";
import { effectiveFigureId, sanitizeSvg, svgSize, svgToStoredImage } from "@/lib/figure-svg";

const GOOD =
  '<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg"><line x1="0" y1="150" x2="400" y2="150" stroke="black"/>' +
  '<text x="10" y="20" font-style="italic">y<tspan baseline-shift="super" font-size="10">2</tspan></text></svg>';

describe("AI가 그린 SVG 안전 정리", () => {
  it("설명 글을 떼고 그림만 남기며 크기를 넣는다", () => {
    const s = sanitizeSvg("여기 그림입니다:\n```svg\n" + GOOD + "\n```")!;
    expect(s.startsWith("<svg")).toBe(true);
    expect(s).toContain('width="400" height="300"');
    expect(s).toContain('<line x1="0" y1="150" x2="400" y2="150" stroke="black"/>');
    expect(s).toContain('<tspan baseline-shift="super" font-size="10">2</tspan>');
    expect(s.endsWith("</svg>")).toBe(true);
  });

  it("script·style·foreignObject·image와 그 안의 내용은 버린다", () => {
    const s = sanitizeSvg(
      '<svg viewBox="0 0 10 10"><script>alert(1)</script><style>*{}</style>' +
        '<foreignObject><div>x</div></foreignObject><image href="http://evil/x.png"/><circle cx="5" cy="5" r="2"/></svg>'
    )!;
    expect(s).not.toMatch(/script|alert|style|foreignObject|image|div|evil/);
    expect(s).toContain("<circle");
  });

  it("이벤트 속성·바깥 링크·javascript는 버린다", () => {
    const s = sanitizeSvg(
      '<svg viewBox="0 0 10 10" onload="alert(1)"><rect x="1" y="1" width="2" height="2" onclick="x()" fill="url(http://evil)" ' +
        'href="javascript:alert(1)" stroke="url(#m)"/></svg>'
    )!;
    expect(s).not.toMatch(/onload|onclick|evil|javascript|href/);
    expect(s).toContain('stroke="url(#m)"');
  });

  it("글자 속 꺾쇠는 글자로 바꾸고, 닫히지 않은 태그는 닫는다", () => {
    const s = sanitizeSvg('<svg viewBox="0 0 10 10"><text x="1" y="1">a<b & c</text><g><line x1="0" y1="0" x2="1" y2="1"/></svg>')!;
    expect(s).toContain("a&lt;b &amp; c");
    expect(s).toMatch(/<\/g><\/svg>$/);
  });

  it("그림이 없거나 viewBox가 없으면 쓰지 않는다", () => {
    expect(sanitizeSvg("그릴 수 없습니다")).toBeNull();
    expect(sanitizeSvg('<svg viewBox="0 0 10 10"><g></g></svg>')).toBeNull();
    expect(sanitizeSvg('<svg><line x1="0" y1="0" x2="1" y2="1"/></svg>')).toBeNull();
  });

  it("저장 형태: SVG 글자·종류·크기", () => {
    const img = svgToStoredImage(GOOD)!;
    expect(img.mime).toBe("image/svg+xml");
    expect(img.width).toBe(400);
    expect(Buffer.from(img.data).toString("utf8")).toContain("<line");
    expect(svgSize('<svg viewBox="0 0 512.4 300">')).toEqual({ width: 512, height: 300 });
  });
});

describe("실제로 쓸 그림 고르기", () => {
  it("새 그림 쓰기를 켰고 새 그림이 있을 때만 새 그림", () => {
    expect(effectiveFigureId({ figureImageId: "a", figureRedrawImageId: "b", useFigureRedraw: true })).toBe("b");
    expect(effectiveFigureId({ figureImageId: "a", figureRedrawImageId: "b", useFigureRedraw: false })).toBe("a");
    expect(effectiveFigureId({ figureImageId: "a", figureRedrawImageId: null, useFigureRedraw: true })).toBe("a");
    expect(effectiveFigureId({ figureImageId: null })).toBeNull();
  });
});
