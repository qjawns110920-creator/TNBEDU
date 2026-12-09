import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getStudentFromRequest } from "@/lib/student-auth";
import { readAnswerPhoto, type PhotoPiece } from "@/lib/claude";
import { cleanPhotoAnswers, photoPrompt, PHOTO_MAX_BYTES, PHOTO_MAX_PIECES, PHOTO_READS_PER_ASSIGNMENT } from "@/lib/photo-answers";

// 학생 앱 "사진으로 답 채우기". [id] = assignmentId
// GET: 남은 횟수 / POST { images: ["data:image/jpeg;base64,...", ...] } (예전 앱은 { image }) → { fills, missing, extra, left }
// 답은 채우기만 한다(제출은 학생이 확인한 뒤 따로). 사진은 저장하지 않는다.

export const maxDuration = 120; // 새 모델이 생각하며 읽느라 20~40초 걸릴 수 있다

type Ctx = { params: Promise<{ id: string }> };

async function access(request: NextRequest, id: string) {
  const student = await getStudentFromRequest(request);
  if (!student) return { error: NextResponse.json({ error: "인증 필요" }, { status: 401 }) };
  const assignment = await prisma.assignment.findUnique({
    where: { id },
    include: { assessment: { include: { worksheet: { include: { items: { orderBy: { number: "asc" } } } } } } },
  });
  if (!assignment) return { error: NextResponse.json({ error: "과제를 찾을 수 없습니다" }, { status: 404 }) };
  const enrolled = await prisma.enrollment.findFirst({ where: { studentId: student.studentId, classId: assignment.classId, status: "active" } });
  if (!enrolled) return { error: NextResponse.json({ error: "이 과제에 접근할 수 없습니다" }, { status: 403 }) };
  if (assignment.studentIds) {
    try {
      const ids = JSON.parse(assignment.studentIds) as string[];
      if (Array.isArray(ids) && ids.length > 0 && !ids.includes(student.studentId)) {
        return { error: NextResponse.json({ error: "배정 대상이 아닙니다" }, { status: 403 }) };
      }
    } catch {
      /* ignore */
    }
  }
  return { student, assignment };
}

async function usedCount(studentId: string, assignmentId: string) {
  return prisma.photoRead.count({ where: { studentId, assignmentId } });
}

export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const a = await access(request, id);
  if ("error" in a) return a.error;
  const used = await usedCount(a.student.studentId, id);
  return NextResponse.json({ left: Math.max(0, PHOTO_READS_PER_ASSIGNMENT - used), enabled: !!process.env.ANTHROPIC_API_KEY });
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const a = await access(request, id);
  if ("error" in a) return a.error;
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "지금은 사진 읽기를 쓸 수 없어요. 직접 입력해 주세요." }, { status: 503 });
  const studentId = a.student.studentId;

  const submitted = await prisma.submission.findFirst({ where: { studentId, assignmentId: id, submittedAt: { not: null } }, select: { id: true } });
  if (submitted) return NextResponse.json({ error: "이미 제출한 숙제예요." }, { status: 409 });

  const body = await request.json().catch(() => ({}));
  // 조각 목록(새 앱) 또는 사진 한 장(예전 앱)
  const raw: unknown[] = Array.isArray(body.images) ? body.images : typeof body.image === "string" ? [body.image] : [];
  const pieces: PhotoPiece[] = [];
  for (const v of raw.slice(0, PHOTO_MAX_PIECES)) {
    const m = typeof v === "string" ? v.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/) : null;
    if (!m) return NextResponse.json({ error: "사진을 읽을 수 없어요. 다시 찍어 주세요." }, { status: 400 });
    pieces.push({ mediaType: m[1] as PhotoPiece["mediaType"], base64: m[2] });
  }
  if (pieces.length === 0) return NextResponse.json({ error: "사진을 읽을 수 없어요. 다시 찍어 주세요." }, { status: 400 });
  if (pieces.reduce((n, p) => n + p.base64.length * 0.75, 0) > PHOTO_MAX_BYTES) {
    return NextResponse.json({ error: "사진이 너무 커요. 다시 찍어 주세요." }, { status: 413 });
  }

  const items = (a.assignment.assessment.worksheet?.items ?? []).map((it) => ({ number: it.number, choicesCount: it.choicesCount }));
  if (items.length === 0) return NextResponse.json({ error: "채울 문항이 없어요." }, { status: 400 });

  // 횟수를 먼저 적어 두고(동시에 여러 번 눌러도 넘지 않게), AI가 실패하면 지운다
  const used = await usedCount(studentId, id);
  if (used >= PHOTO_READS_PER_ASSIGNMENT) {
    return NextResponse.json({ error: `사진 읽기는 숙제 하나에 ${PHOTO_READS_PER_ASSIGNMENT}번까지예요. 남은 답은 직접 입력해 주세요.`, left: 0 }, { status: 429 });
  }
  const rec = await prisma.photoRead.create({ data: { studentId, assignmentId: id } });
  try {
    const read = await readAnswerPhoto({ pieces, prompt: photoPrompt(items) });
    const result = cleanPhotoAnswers(items, read);
    // 번호 → itemId(학생 앱 답 칸 열쇠)
    const idByNumber = new Map((a.assignment.assessment.worksheet?.items ?? []).map((it) => [it.number, it.id]));
    return NextResponse.json({
      fills: result.fills.map((f) => ({ ...f, itemId: idByNumber.get(f.number) })),
      missing: result.missing,
      extra: result.extra,
      left: Math.max(0, PHOTO_READS_PER_ASSIGNMENT - used - 1),
    });
  } catch (e) {
    await prisma.photoRead.delete({ where: { id: rec.id } }).catch(() => {});
    console.error("답 사진 읽기 실패:", e);
    return NextResponse.json({ error: "사진에서 답을 읽지 못했어요. 밝은 곳에서 종이 전체가 나오게 다시 찍어 주세요." }, { status: 502 });
  }
}
