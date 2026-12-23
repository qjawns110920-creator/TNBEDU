import { afterEach, describe, expect, it, vi } from "vitest";
import { putToR2, R2_CORS_HINT } from "@/lib/r2-upload-client";

afterEach(() => vi.unstubAllGlobals());

describe("브라우저 → R2 올리기 실패 안내", () => {
  it("브라우저가 막으면(CORS, Failed to fetch) CORS 설정 안내", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(putToR2("https://x", new Blob(["a"]), "video/mp4")).rejects.toThrow(R2_CORS_HINT);
  });
  it("403이면 열쇠 권한 안내, 그 밖은 상태 번호", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 403 })));
    await expect(putToR2("https://x", new Blob(["a"]), "video/mp4")).rejects.toThrow(/403/);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 500 })));
    await expect(putToR2("https://x", new Blob(["a"]), "video/mp4")).rejects.toThrow(/500/);
  });
  it("성공이면 그냥 끝", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 200 })));
    await expect(putToR2("https://x", new Blob(["a"]), "video/mp4")).resolves.toBeUndefined();
  });
});
