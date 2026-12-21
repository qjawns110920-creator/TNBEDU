// 문제 묶음 가져오기(관리자): 미리 정리한 문제 묶음 파일(JSON) 한 문항을 검사·정리한다.
// 서버 전용(유형코드표가 커서). 화면은 /api/math-problems/import 의 dryRun으로 검사 결과를 받는다.
//
// 묶음 파일 모양: { "format": "tnbmath-bank", "version": 1, "items": [ 문항, ... ] }
// 문항: { source, sourceType?, number?, label?, page?, grade?, typeCode?, unit?, difficulty?,
//         problemLatex, answer?, solution?, figure?: { base64, mime, width?, height? } }
import { findMathType } from "@/lib/math-types";
import { SOURCE_TYPES } from "@/lib/content-policy";
import { normalizeDifficulty, type Difficulty } from "@/lib/difficulty";
import type { MathImageInput } from "@/lib/math-image";

export const BANK_FORMAT = "tnbmath-bank";

export interface ImportItem {
  source: string;
  sourceType: (typeof SOURCE_TYPES)[number];
  number: number | null;
  label: string | null; // 교재에 적힌 문항 이름(예 "001-1 (2)")
  page: number | null;
  grade: string | null;
  typeCode: string | null;
  unit: string | null;
  difficulty: Difficulty | null;
  problemLatex: string;
  answer: string | null;
  solution: string | null;
  figure: MathImageInput | null;
}

export type CheckResult = { ok: true; item: ImportItem; warnings: string[] } | { ok: false; error: string };

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const posInt = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null);

export function checkImportItem(raw: unknown): CheckResult {
  if (!raw || typeof raw !== "object") return { ok: false, error: "문항 모양이 아니에요" };
  const r = raw as Record<string, unknown>;
  const problemLatex = text(r.problemLatex);
  if (!problemLatex) return { ok: false, error: "문제 본문이 비어 있어요" };
  const source = text(r.source);
  if (!source) return { ok: false, error: "출처가 비어 있어요" };
  const st = text(r.sourceType) ?? "기출";
  if (!(SOURCE_TYPES as readonly string[]).includes(st)) return { ok: false, error: `출처 종류가 이상해요: ${st}` };

  const warnings: string[] = [];
  let grade = text(r.grade);
  let unit = text(r.unit);
  let typeCode = text(r.typeCode);
  if (typeCode) {
    const t = findMathType(typeCode);
    if (!t) return { ok: false, error: `유형코드표에 없는 코드예요: ${typeCode}` };
    if (grade && grade !== t.course.grade) warnings.push(`학년 ${grade} → 유형의 학년 ${t.course.grade}로 맞춤`);
    grade = t.course.grade;
    unit = unit ?? t.unit.name;
  } else {
    typeCode = null;
    warnings.push("유형 없음");
  }
  if (!grade) warnings.push("학년 없음");

  const rawDiff = text(r.difficulty);
  const difficulty = normalizeDifficulty(rawDiff);
  if (rawDiff && !difficulty) warnings.push(`난이도 '${rawDiff}'는 모르는 값이라 비워 둠`);

  const answer = text(r.answer);
  const solution = text(r.solution);
  if (!answer) warnings.push("정답 없음");
  if (!solution) warnings.push("해설 없음");

  let figure: MathImageInput | null = null;
  if (r.figure != null) {
    const f = r.figure as Record<string, unknown>;
    if (typeof f.base64 !== "string" || !["image/png", "image/jpeg"].includes(f.mime as string))
      return { ok: false, error: "그림 형식이 이상해요(PNG/JPEG)" };
    figure = { base64: f.base64, mime: f.mime as string, width: posInt(f.width) ?? undefined, height: posInt(f.height) ?? undefined };
  }

  return {
    ok: true,
    warnings,
    item: {
      source,
      sourceType: st as ImportItem["sourceType"],
      number: posInt(r.number),
      label: text(r.label)?.slice(0, 40) ?? null,
      page: posInt(r.page),
      grade,
      typeCode,
      unit,
      difficulty,
      problemLatex,
      answer,
      solution,
      figure,
    },
  };
}
