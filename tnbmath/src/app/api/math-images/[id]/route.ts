import { NextRequest } from "next/server";
import { readMathImage } from "@/lib/math-image-store";
import { requireStaff } from "@/lib/api-auth";

// 수학 문제 그림 제공(R2 또는 로컬 DB). 이미지는 한 번 저장되면 바뀌지 않으므로(교체 시 새 id) 오래 캐시해도 된다.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return new Response("권한 없음", { status: 403 });
  const { id } = await params;
  const img = await readMathImage(id);
  if (!img) return new Response("없음", { status: 404 });
  return new Response(new Uint8Array(img.bytes), {
    headers: {
      "Content-Type": img.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      // AI가 그린 SVG는 정리한 뒤 저장하지만, 주소를 바로 열어도 스크립트가 돌지 않게 한 번 더 막는다
      ...(img.mime === "image/svg+xml" ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}),
    },
  });
}
