import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/api-auth";
import { CODE_TTL_MS, newAccessCode, validateProfile } from "@/lib/placement";

// 입학테스트 목록(최근 200건) + 입학테스트용 학습지
export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const [tests, worksheets] = await Promise.all([
    prisma.placementTest.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true, mode: true, status: true, accessCode: true, codeExpiresAt: true, name: true, grade: true, school: true,
        score: true, totalPoints: true, correctCount: true, itemCount: true, createdAt: true, submittedAt: true,
        studentId: true, piiDeletedAt: true,
        worksheet: { select: { id: true, title: true } },
        _count: { select: { answers: { where: { needsReview: true } } } },
      },
    }),
    prisma.worksheet.findMany({
      where: { isPlacement: true, deletedAt: null }, // 휴지통 학습지는 빼고
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, grade: true, _count: { select: { items: true } } },
    }),
  ]);
  return NextResponse.json({ tests, worksheets });
}

// 응시 시작. body: { worksheetId, mode: "app" | "paper", (종이면) name, grade, school?, parentPhone, consent }
// - app: 1회용 응시 코드를 만든다(학생이 태블릿에서 이름·연락처를 적고 동의한 뒤 푼다)
// - paper: 선생님이 응시자 정보를 적고(동의 받음 확인) 나중에 답을 입력한다
export async function POST(request: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const mode = body?.mode === "paper" ? "paper" : "app";
  const ws = typeof body?.worksheetId === "string"
    ? await prisma.worksheet.findUnique({
        where: { id: body.worksheetId },
        select: { id: true, isPlacement: true, deletedAt: true, items: { select: { mathProblemId: true } } },
      })
    : null;
  if (!ws || !ws.isPlacement || ws.deletedAt) return NextResponse.json({ error: "입학테스트용 학습지를 골라 주세요" }, { status: 400 });
  if (ws.items.length === 0) return NextResponse.json({ error: "문항이 없는 학습지예요" }, { status: 400 });

  if (mode === "app") {
    // 태블릿 응시는 화면에 문제를 보여 줘야 하므로 문제은행에서 만든 학습지만 된다
    if (ws.items.some((it) => !it.mathProblemId)) {
      return NextResponse.json(
        { error: "문제 파일만 있는 학습지는 태블릿으로 볼 수 없어요. 종이 응시로 시작해 주세요." },
        { status: 400 }
      );
    }
    let accessCode = newAccessCode();
    for (let i = 0; i < 3 && (await prisma.placementTest.findUnique({ where: { accessCode }, select: { id: true } })); i++) {
      accessCode = newAccessCode();
    }
    const test = await prisma.placementTest.create({
      data: { worksheetId: ws.id, mode, accessCode, codeExpiresAt: new Date(Date.now() + CODE_TTL_MS) },
    });
    return NextResponse.json({ test }, { status: 201 });
  }

  const profile = validateProfile(body ?? {});
  if (typeof profile === "string") return NextResponse.json({ error: profile }, { status: 400 });
  const test = await prisma.placementTest.create({
    data: { worksheetId: ws.id, mode, ...profile, consentAt: new Date(), startedAt: new Date(), status: "in_progress" },
  });
  return NextResponse.json({ test }, { status: 201 });
}
