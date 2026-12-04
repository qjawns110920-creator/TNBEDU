// 응시 코드로 입학테스트 찾기(로그인 없는 응시 API 공통). 코드가 맞고 기한 안일 때만 돌려준다.
import { prisma } from "@/lib/db";
import { codeUsable, normalizeCode } from "@/lib/placement";

export const NOT_FOUND = "응시 코드가 맞지 않거나 시간이 지났어요. 선생님께 새 코드를 받아 주세요.";

export async function loadByCode(raw: string) {
  const code = normalizeCode(raw);
  if (code.length !== 8) return null;
  const t = await prisma.placementTest.findUnique({
    where: { accessCode: code },
    select: { id: true, status: true, accessCode: true, codeExpiresAt: true, consentAt: true, name: true, worksheetId: true },
  });
  if (!t || !codeUsable(t, new Date())) return null;
  return t;
}
