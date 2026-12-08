import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { plainAnswer } from "@/lib/math-answer";
import { requireStaff } from "@/lib/api-auth";
import { findMathType } from "@/lib/math-types";
import { SOURCE_TYPES } from "@/lib/content-policy";
import { duplicateKey } from "@/lib/math-duplicate";
import { deleteMathProblems } from "@/lib/math-problem-delete";
import { normalizeDifficulty } from "@/lib/difficulty";

// 수학 문제 수정 (LaTeX·정답·출처·메타)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const data: Record<string, string | boolean | null> = {};
  for (const f of ["source", "sourceType", "grade", "unit", "difficulty", "problemLatex", "answer", "answerLatex", "solution", "typeCode"] as const) {
    if (typeof body[f] === "string") data[f] = body[f].trim() || null;
  }
  // 정답에 섞인 \text{m} 같은 글자용 LaTeX는 걷어 내고 저장(①~⑤는 그대로)
  if (typeof data.answer === "string") data.answer = plainAnswer(data.answer) || null;
  // "새 그림 쓰기" 켜기·끄기: 새 그림이 있을 때만 켤 수 있다
  if (typeof body.useFigureRedraw === "boolean") {
    if (body.useFigureRedraw) {
      const cur = await prisma.mathProblem.findUnique({ where: { id }, select: { figureRedrawImageId: true } });
      if (!cur?.figureRedrawImageId) return NextResponse.json({ error: "새로 그린 그림이 없어요" }, { status: 400 });
    }
    data.useFigureRedraw = body.useFigureRedraw;
  }
  // 정답을 바꾸면 '선생님이 넣은 정답'으로 표시(같은 값을 다시 보내면 그대로 둔다)
  if ("answer" in data) {
    const cur = await prisma.mathProblem.findUnique({ where: { id }, select: { answer: true } });
    // 저장된 값을 걷어 낸 것과 같으면(250\text{m} → 250m) 선생님이 바꾼 게 아니다
    if ((cur?.answer ? plainAnswer(cur.answer) || null : null) !== data.answer) data.answerSource = data.answer ? "선생님" : null;
  }
  // 난이도는 5단계만(예전 "킬러"는 "최상"으로 저장)
  if (typeof data.difficulty === "string") {
    const d = normalizeDifficulty(data.difficulty);
    if (!d) return NextResponse.json({ error: "난이도는 하·중하·중·상·최상 중 하나예요" }, { status: 400 });
    data.difficulty = d;
  }
  // 출처 종류는 정해진 값만(학생 앱 공개 여부가 이 값으로 정해진다)
  if (typeof data.sourceType === "string" && !(SOURCE_TYPES as readonly string[]).includes(data.sourceType)) {
    return NextResponse.json({ error: `출처 종류는 ${SOURCE_TYPES.join("·")} 중 하나예요` }, { status: 400 });
  }
  // 유형 코드는 코드표에 있는 것만(오타로 엉뚱한 코드가 저장되지 않게)
  if (typeof data.typeCode === "string" && !findMathType(data.typeCode)) {
    return NextResponse.json({ error: `유형코드표에 없는 코드예요: ${data.typeCode}` }, { status: 400 });
  }
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "변경할 내용이 없습니다" }, { status: 400 });
  }
  // 본문을 고치면 중복 검사용 글자도 다시 만든다
  if (typeof data.problemLatex === "string") data.dupKey = duplicateKey(data.problemLatex);
  const problem = await prisma.mathProblem.update({ where: { id }, data });
  return NextResponse.json({ problem });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "권한 없음" }, { status: 403 });
  const { id } = await params;
  // 그림까지 함께 지우고, 학습지에 쓰인 문제는 지우지 않는다
  const { removed, kept } = await deleteMathProblems([id]);
  if (kept.length > 0) {
    return NextResponse.json(
      { error: `이 문제는 학습지에 쓰이고 있어 지울 수 없어요: ${kept[0].worksheets.join(", ")}` },
      { status: 409 }
    );
  }
  if (removed === 0) return NextResponse.json({ error: "이미 지워진 문제예요" }, { status: 404 });
  return NextResponse.json({ success: true });
}
