import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ prisma: {} }));
import { AI_MODEL, extractRequest, isExtractMode } from "@/lib/claude";

const media = { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: "AAA" } };

describe("문제 인식 요청 모양(비용 줄이기)", () => {
  it("정확=Sonnet 5.5 생각 끄기(between_tools), 절약=Haiku 5.5 생각 끄기(disabled)", () => {
    const a = extractRequest("accurate", media, "규칙", "힌트", 8192);
    expect(a.model).toBe("claude-sonnet-5-5");
    expect(a.thinking).toEqual({ type: "between_tools" });
    const s = extractRequest("saver", media, "규칙", "힌트", 8192);
    expect(s.model).toBe("claude-haiku-5-5");
    expect(s.thinking).toEqual({ type: "disabled" });
  });

  it("예전 모델로 다시 할 때는 thinking 없이 지금 모델", () => {
    const f = extractRequest("fallback", media, "규칙", "힌트", 16000);
    expect(f.model).toBe(AI_MODEL);
    expect(f.thinking).toBeUndefined();
    expect(f.max_tokens).toBe(16000);
  });

  it("매 쪽 같은 안내문은 system에 캐시 표시, 쪽마다 다른 힌트는 user 끝(이미지 뒤)", () => {
    const a = extractRequest("accurate", media, "규칙", "- 출처 힌트: 2025 수능", 8192);
    expect(a.system).toEqual([{ type: "text", text: "규칙", cache_control: { type: "ephemeral" } }]);
    const content = a.messages[0].content as { type: string; text?: string }[];
    expect(content.map((c) => c.type)).toEqual(["image", "text"]);
    expect(content[1].text).toContain("2025 수능");
  });

  it("모드 값 검사", () => {
    expect(isExtractMode("saver")).toBe(true);
    expect(isExtractMode("haiku")).toBe(false);
    expect(isExtractMode(undefined)).toBe(false);
  });
});
