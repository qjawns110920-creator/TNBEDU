"use client";

import { runAutoAnswer, runAutoType } from "@/lib/auto-type-client";
import { ANSWER_SOURCE_LABEL, matchPrinted, parsePrintedAnswers, type AnswerSource, type PrintedAnswer } from "@/lib/math-answer-fill";
import { useEffect, useRef, useState } from "react";
import FavoriteStar, { useFavorites } from "@/components/math/FavoriteStar";
import { useRouter } from "next/navigation";
import MathText from "@/components/MathText";
import { answerView } from "@/lib/math-answer-view";
import VariantPanel from "@/components/math/VariantPanel";
import ProblemCard from "@/components/math/ProblemCard";
import { SAVED_CHECK_LABEL, VARIANT_KIND_LABEL, canMakeVariant, type SavedVariantCheck, type VariantKind } from "@/lib/math-variant";
import { effectiveFigureId } from "@/lib/figure-svg";
import FigureCropper from "@/components/math/FigureCropper";
import FigureBulkCheck from "@/components/math/FigureBulkCheck";
import GradeBulkCheck from "@/components/math/GradeBulkCheck";
import MathProblemEditor from "@/components/math/MathProblemEditor";
import FigureRedrawPanel, { svgDataUrl, type RedrawStatus } from "@/components/math/FigureRedrawPanel";
import MathTypePicker from "@/components/math/MathTypePicker";
import LectureDialog from "@/components/lecture/LectureDialog";
import { cropToJpeg, figureToJpeg, locateFigureOnPage, openPages, pageToJpeg, type EncodedImage } from "@/lib/page-images";
import { FIGURE_ISSUE_TEXT, type FigureIssue } from "@/lib/figure-trim";
import { hiddenFromStudents, SOURCE_TYPES } from "@/lib/content-policy";
import { DIFFICULTIES, difficultyLabelOf } from "@/lib/difficulty";

interface MathProblem {
  id: string;
  answerSource?: string | null;
  source: string | null;
  sourceType: string | null;
  grade: string | null;
  unit: string | null;
  difficulty: string | null;
  number: number | null;
  sourcePage: number | null;
  problemLatex: string;
  answer: string | null;
  solution: string | null;
  cropImageId: string | null;
  figureImageId: string | null;
  figureRedrawImageId: string | null; // AI가 새로 그린 그림
  useFigureRedraw: boolean; // 켜져 있으면 인쇄·학생 앱에 새 그림을 쓴다
  typeCode: string | null;
  variantOfId: string | null; // AI 변형 문제면 원본 id
  variantKind: string | null;
  variantCheck: string | null;
  lectureVideoId?: string | null; // 해설강의 영상(Video.id)
  label?: string | null; // 교재에 적힌 문항 이름
}

// AI가 새로 그린 그림(확인 목록용, 아직 저장 전)
interface DraftRedraw {
  status: RedrawStatus;
  svg: string | null;
  error: string | null;
  use: boolean;
}

// 한 번에 그리는 그림 수(너무 많이 동시에 보내면 AI 쪽에서 거절될 수 있다)
const REDRAW_CONCURRENCY = 3;

type Box = [number, number, number, number];

// 업로드 인식 결과(아직 저장 전)
interface ExtractedProblem {
  number?: number;
  problemLatex: string;
  solution?: string;
  unit?: string;
  difficulty?: string;
  gradeGuess?: string; // 단원으로 본 학년(서버가 유형코드표로 정함)
  box?: Box | null;
  figureBox?: Box | null;
}

// 확인 목록의 한 문항: 고른 것만 은행에 저장한다
interface Draft {
  key: string;
  source: string;
  sourceType: string;
  grade: string;
  page: number;
  number: number | null;
  problemLatex: string;
  solution: string | null;
  unit: string | null;
  difficulty: string | null;
  crop: EncodedImage | null;
  figure: EncodedImage | null;
  figureIssues?: FigureIssue[]; // 그림 자동 자르기가 애매한 이유(있으면 '그림 확인 필요' 표시)
  redraw?: DraftRedraw;
  checked: boolean;
  duplicate?: { id: string; label: string; similarity: number } | null; // 이미 은행에 있는 같은 문제
  answer?: string | null; // 같은 파일의 정답·해설 쪽에서 읽은 정답
  answerCheck?: boolean; // 빠른정답과 해설의 답이 달라 빠른정답으로 넣음(확인 필요)
  gradeGuess?: string | null; // 단원으로 본 학년. 고른 학년(grade)과 다르면 경고
}

// 정답·해설 파일에 해설이 하나라도 있었나(없으면 빠른정답만 있는 파일이라 "해설 못 넣음"을 알리지 않는다)
const withSolutionRead = (answers: PrintedAnswer[]) => answers.some((a) => a.solution);

// 확인 목록 문제 중 이미 은행에 있는 것을 찾는다. 검사가 실패해도 올리기는 계속한다.
async function findDuplicates(
  source: string,
  drafts: { key: string; problemLatex: string }[]
): Promise<Record<string, { id: string; label: string; similarity: number }>> {
  try {
    const res = await fetch("/api/math-problems/duplicates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: source || undefined, items: drafts.map((d) => ({ key: d.key, problemLatex: d.problemLatex })) }),
    });
    if (!res.ok) return {};
    return (await res.json()).matches ?? {};
  } catch {
    return {};
  }
}

const GRADES = ["초1", "초2", "초3", "초4", "초5", "초6", "중1", "중2", "중3", "고1", "고2", "고3"];
const SELECTION_KEY = "mathbank-selection";
// 문제 인식 모드(정확=Sonnet 5.5 / 절약=Haiku 5.5). 마지막 선택을 이 브라우저에 기억
type ExtractMode = "accurate" | "saver";
const EXTRACT_MODE_KEY = "mathbank-extract-mode";
function loadExtractMode(): ExtractMode {
  try {
    return localStorage.getItem(EXTRACT_MODE_KEY) === "saver" ? "saver" : "accurate";
  } catch {
    return "accurate";
  }
}

function loadSelection(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SELECTION_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default function MathBankPage() {
  const router = useRouter();
  const [problems, setProblems] = useState<MathProblem[]>([]);
  const [facets, setFacets] = useState<{ grades: string[]; units: string[]; sources: string[] }>({
    grades: [],
    units: [],
    sources: [],
  });
  const [loading, setLoading] = useState(true);

  // 업로드
  const [source, setSource] = useState("");
  const [sourceType, setSourceType] = useState("기출");
  const [uploadGrade, setUploadGrade] = useState(""); // "" = 자동(단원으로 학년을 정함)
  const [extractMode, setExtractMode] = useState<ExtractMode>("accurate");
  const [ingesting, setIngesting] = useState(false);
  const [ingestLog, setIngestLog] = useState("");
  const stopRef = useRef(false);
  const [pageFrom, setPageFrom] = useState("");
  const [answerFile, setAnswerFile] = useState<File | null>(null); // 함께 읽을 정답·해설 PDF(선택)
  const [pageTo, setPageTo] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [draftOriginal, setDraftOriginal] = useState<Record<string, boolean>>({});

  // 그림 새로 그리기(확인 목록): 순서대로 줄 세워 REDRAW_CONCURRENCY개씩 그린다
  const redrawQueue = useRef<(() => Promise<void>)[]>([]);
  const redrawActive = useRef(0);
  function pumpRedraw() {
    while (redrawActive.current < REDRAW_CONCURRENCY && redrawQueue.current.length > 0) {
      const job = redrawQueue.current.shift()!;
      redrawActive.current++;
      job().finally(() => {
        redrawActive.current--;
        pumpRedraw();
      });
    }
  }
  function patchDraftRedraw(key: string, patch: Partial<DraftRedraw>) {
    setDrafts((list) =>
      list.map((x) =>
        x.key === key
          ? { ...x, redraw: { ...(x.redraw ?? { status: "idle", svg: null, error: null, use: false }), ...patch } }
          : x
      )
    );
  }
  function redrawDraft(key: string, figure: EncodedImage, problemLatex: string, note?: string) {
    // 새로 그리면 선생님이 다시 확인해야 하므로 "새 그림 쓰기"는 끈다
    patchDraftRedraw(key, { status: "drawing", error: null, use: false });
    redrawQueue.current.push(async () => {
      try {
        const res = await fetch("/api/math-problems/redraw", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ figure, problemLatex, note }),
        });
        const r = await res.json().catch(() => ({}));
        if (!res.ok || !r.svg) throw new Error(r.error || "그리지 못했어요");
        patchDraftRedraw(key, { status: "done", svg: r.svg });
      } catch (e) {
        patchDraftRedraw(key, { status: "error", error: e instanceof Error ? e.message : "그리지 못했어요" });
      }
    });
    pumpRedraw();
  }

  // 저장 안 한 인식 결과가 있으면 창을 닫거나 새로 고칠 때 한 번 묻는다(AI로 다시 읽어야 하므로)
  useEffect(() => {
    if (drafts.length === 0 && !ingesting) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafts.length, ingesting]);

  // 필터
  const [fGrade, setFGrade] = useState("");
  const [fUnit, setFUnit] = useState("");
  const [fSource, setFSource] = useState("");
  const [fDiff, setFDiff] = useState("");
  const [fKind, setFKind] = useState(""); // 출처 종류: 기출·교재·자작
  // 유형코드표에서 "문제 보기"로 오면 ?type= 으로 그 유형을 거른다
  const [fType, setFType] = useState("");
  const [fFav, setFFav] = useState(false); // 내 ★만
  const fav = useFavorites();
  const [q, setQ] = useState("");

  // 선택(학습지 만들기) — 필터를 바꿔도·새로고침해도 유지, 선택한 순서 = 학습지 순서
  const [selected, setSelected] = useState<string[]>([]);
  const [showOriginal, setShowOriginal] = useState<Record<string, boolean>>({});
  const [variantOpen, setVariantOpen] = useState<Record<string, boolean>>({});
  const [cropping, setCropping] = useState<MathProblem | null>(null);
  const [bulkCheck, setBulkCheck] = useState(false);
  const [gradeCheck, setGradeCheck] = useState(false);
  const [draftCropping, setDraftCropping] = useState<string | null>(null); // 저장 전 그림 다시 자르기(확인 목록 key)
  const [editing, setEditing] = useState<MathProblem | null>(null);
  const [lectureFor, setLectureFor] = useState<MathProblem | null>(null); // 해설강의 창을 연 문제
  // 저장된 문제의 그림 다시 그리기 진행 상태
  const [bankRedraw, setBankRedraw] = useState<Record<string, { status: RedrawStatus; error: string | null }>>({});

  function replaceProblem(updated: MathProblem) {
    setProblems((list) => list.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)));
  }
  async function redrawSaved(id: string, note?: string) {
    setBankRedraw((s) => ({ ...s, [id]: { status: "drawing", error: null } }));
    try {
      const res = await fetch(`/api/math-problems/${id}/redraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(r.error || "그리지 못했어요");
      replaceProblem(r.problem);
      setBankRedraw((s) => ({ ...s, [id]: { status: "done", error: null } }));
    } catch (e) {
      setBankRedraw((s) => ({ ...s, [id]: { status: "error", error: e instanceof Error ? e.message : "그리지 못했어요" } }));
    }
  }
  async function setUseRedraw(id: string, use: boolean) {
    const res = await fetch(`/api/math-problems/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ useFigureRedraw: use }),
    });
    const r = await res.json().catch(() => ({}));
    if (!res.ok) return alert(r.error || "바꾸지 못했어요");
    replaceProblem(r.problem);
  }

  useEffect(() => {
    setSelected(loadSelection());
    setExtractMode(loadExtractMode());
    const sp0 = new URLSearchParams(window.location.search);
    const t = sp0.get("type");
    if (t) setFType(t);
    if (sp0.get("fav") === "1") setFFav(true); // 학습지 화면의 "즐겨찾는 문제" 탭에서 왔을 때
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(SELECTION_KEY, JSON.stringify(selected));
    } catch {
      /* 저장 불가 환경이면 이번 화면에서만 유지 */
    }
  }, [selected]);

  // quiet: 목록을 "불러오는 중"으로 바꾸지 않고 조용히 새로 고친다(열린 변형 패널의 저장 전 문제가 사라지지 않게)
  async function load(quiet = false) {
    if (!quiet) setLoading(true);
    const sp = new URLSearchParams();
    if (fGrade) sp.set("grade", fGrade);
    if (fUnit) sp.set("unit", fUnit);
    if (fSource) sp.set("source", fSource);
    if (fDiff) sp.set("difficulty", fDiff);
    if (fKind) sp.set("sourceType", fKind);
    if (fType) sp.set("type", fType);
    if (fFav) sp.set("fav", "1");
    if (q.trim()) sp.set("q", q.trim());
    const d = await (await fetch(`/api/math-problems?${sp}`)).json();
    const list: MathProblem[] = d.problems || [];
    setProblems(list);
    setFacets(d.facets || { grades: [], units: [], sources: [] });
    setLoading(false);
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fGrade, fUnit, fSource, fDiff, fKind, fType, fFav]);

  // 쪽마다: 쪽 이미지 인식 → 문항 영역·그림을 잘라 "확인 목록"에 담는다(아직 저장 안 함).
  // 선생님이 확인 목록에서 고른 문항만 은행에 저장한다. 인식이 실패한 쪽은 건너뛰고 끝에 알려 준다.
  async function onFile(file: File) {
    setIngesting(true);
    stopRef.current = false;
    let found = 0;
    const failed: number[] = [];
    let failReason = ""; // 첫 실패 이유(화면에 보여 줘서 원인을 알 수 있게)
    const meta = { source: source.trim(), sourceType, grade: uploadGrade };
    const printed: PrintedAnswer[] = []; // 정답·해설 쪽에서 읽은 번호별 정답
    const uploaded: { key: string; number: number | null; problemLatex: string }[] = [];
    try {
      setIngestLog("파일 여는 중...");
      const doc = await openPages(file);
      const from = Math.max(1, Math.min(doc.count, Number(pageFrom) || 1));
      const to = Math.max(from, Math.min(doc.count, Number(pageTo) || doc.count));
      for (let page = from; page <= to; page++) {
        if (stopRef.current) break;
        setIngestLog(`쪽 ${page}/${doc.count} 인식 중 · 지금까지 문제 ${found}개 찾음` + (failed.length ? ` · 실패한 쪽 ${failed.join(", ")}(${failReason})` : ""));
        try {
          const canvas = await doc.render(page);
          const img = pageToJpeg(canvas);
          const res = await fetch("/api/math-problems/ingest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              base64: img.base64,
              mediaType: img.mime,
              source: meta.source || undefined,
              grade: meta.grade || undefined,
              page,
              mode: extractMode,
            }),
          });
          const r = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(r.error || "인식 실패");
          printed.push(...((r.answers ?? []) as PrintedAnswer[]));
          const list = (r.problems ?? []) as ExtractedProblem[];
          // 그림: 문제 영역에서 픽셀로 그림 덩어리를 직접 찾고(AI 그림 위치는 어느 덩어리인지 고르는 참고만),
          // PDF면 그 영역만 3배 해상도로 다시 그려 선명하게 저장한다(page-images.ts).
          // 자동 결과가 애매하면 figureIssues를 달아 확인 목록에 '그림 확인 필요'로 보여 준다.
          const found0: Draft[] = [];
          for (let i = 0; i < list.length; i++) {
            const p = list[i];
            // 그림 찾기에서 오류가 나도 그 쪽 전체가 실패하지 않게: 예전 방식으로 자르고 '확인 필요'를 단다
            let loc: ReturnType<typeof locateFigureOnPage> = { region: null, issues: [] };
            let figure: EncodedImage | null = null;
            try {
              loc = locateFigureOnPage(canvas, p.box, p.figureBox);
              if (loc.region) figure = await figureToJpeg(doc, page, canvas, loc.region);
            } catch (e) {
              console.warn(`쪽 ${page} 그림 찾기 오류`, e);
              loc = { region: null, issues: p.figureBox ? ["not_found"] : [] };
            }
            if (!figure && p.figureBox) {
              try {
                figure = cropToJpeg(canvas, p.figureBox, 0.02, 1200, true, p.box); // 못 찾으면 예전 방식
              } catch {
                figure = null;
              }
            }
            found0.push({
              key: `${Date.now()}-${page}-${i}`,
              ...meta,
              // 학년: 고르면 그 학년(단원과 다르면 확인 목록에 경고), '자동'이면 단원으로 정한 학년
              grade: meta.grade || p.gradeGuess || "",
              gradeGuess: p.gradeGuess ?? null,
              page,
              number: p.number ?? null,
              problemLatex: p.problemLatex,
              solution: p.solution ?? null,
              unit: p.unit ?? null,
              difficulty: p.difficulty ?? null,
              crop: p.box ? cropToJpeg(canvas, p.box) : null,
              figure,
              figureIssues: loc.issues,
              checked: true,
            });
          }
          // 이미 은행에 있는 문제는 경고를 달고 처음부터 고르지 않은 상태로 둔다
          const dups = await findDuplicates(meta.source, found0);
          const drafts = found0.map((d) => (dups[d.key] ? { ...d, duplicate: dups[d.key], checked: false } : d));
          found += drafts.length;
          uploaded.push(...drafts.map((d) => ({ key: d.key, number: d.number, problemLatex: d.problemLatex })));
          setDrafts((d) => [...d, ...drafts]);
          // 그림 새로 그리기는 지금 자동으로 하지 않는다(2026-12-04 원장님 결정: 결과 품질을 고칠 때까지
          // 비용 절약). 필요한 문제만 "AI로 새로 그리기" 버튼으로 그린다.
        } catch (e) {
          console.warn(`쪽 ${page} 인식 실패`, e);
          failed.push(page);
          if (!failReason) failReason = e instanceof Error ? e.message : String(e);
        }
      }
      // 함께 고른 정답·해설 파일: 모든 쪽에서 정답만 읽는다
      const failedAns: number[] = [];
      if (answerFile && !stopRef.current) {
        setIngestLog("정답·해설 파일 여는 중...");
        const adoc = await openPages(answerFile);
        for (let page = 1; page <= adoc.count; page++) {
          if (stopRef.current) break;
          setIngestLog(`정답·해설 ${page}/${adoc.count}쪽 읽는 중 · 문제 ${found}개, 지금까지 정답 ${parsePrintedAnswers(printed).length}개`);
          try {
            const img = pageToJpeg(await adoc.render(page));
            const res = await fetch("/api/math-problems/ingest", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ base64: img.base64, mediaType: img.mime, page, answerKey: true, mode: extractMode }),
            });
            const r = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(r.error || "인식 실패");
            printed.push(...((r.answers ?? []) as PrintedAnswer[]));
          } catch (e) {
            console.warn(`정답 ${page}쪽 인식 실패`, e);
            failedAns.push(page);
          }
        }
      }
      // 정답·해설 쪽이 있었으면 번호를 맞춰 정답을 넣는다. 이 파일에 없는 번호는 같은 출처의 은행 문제에 넣는다
      let answerNote = "";
      const answers = parsePrintedAnswers(printed);
      if (answers.length) {
        const m = matchPrinted(uploaded, answers);
        const withSolution = [...m.values()].filter((v) => v.solution).length;
        if (m.size)
          setDrafts((ds) =>
            ds.map((d) => {
              const hit = m.get(d.key);
              // 해설: 문제 쪽에 풀이가 같이 인쇄돼 있었으면 그대로 두고, 없을 때만 해설 쪽 것을 넣는다
              return hit
                ? {
                    ...d,
                    answer: hit.answer ?? d.answer ?? null,
                    answerCheck: !!hit.answerCheck,
                    solution: d.solution || hit.solution || null,
                  }
                : d;
            })
          );
        const usedNumbers = new Set(uploaded.filter((u) => m.has(u.key)).map((u) => u.number));
        const rest = answers.filter((a) => !usedNumbers.has(a.number));
        let bankFilled = 0;
        if (rest.length && meta.source) {
          const fr = await fetch("/api/math-problems/fill-answers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ source: meta.source, answers: rest }),
          });
          bankFilled = (await fr.json().catch(() => ({}))).filled ?? 0;
        }
        // 이번에 올린 문제 중 정답·해설을 못 넣은 번호를 알려 준다(선생님이 바로 찾아 채울 수 있게)
        const numbered = uploaded.filter((u) => u.number != null);
        const list = (xs: typeof numbered) => [...new Set(xs.map((u) => u.number))].sort((a, b) => a! - b!).join(", ");
        const noAnswer = numbered.filter((u) => !m.get(u.key)?.answer);
        const noSolution = withSolutionRead(answers) ? numbered.filter((u) => !m.get(u.key)?.solution) : [];
        const checks = numbered.filter((u) => m.get(u.key)?.answerCheck);
        answerNote =
          ` 정답·해설 쪽에서 ${answers.length}개 번호를 읽어 ${m.size}문제에 넣었어요` +
          (withSolution ? `(해설 ${withSolution}개 포함).` : ".") +
          (noAnswer.length ? ` 정답을 못 넣은 번호: ${list(noAnswer)}.` : "") +
          (noSolution.length ? ` 해설을 못 넣은 번호: ${list(noSolution)}.` : "") +
          (checks.length ? ` 빠른정답과 해설의 답이 달라 빠른정답으로 넣은 번호: ${list(checks)}(확인 필요).` : "") +
          (bankFilled ? ` 이미 저장된 같은 출처 문제 ${bankFilled}개에도 넣었어요.` : "") +
          (rest.length && !meta.source && !uploaded.length ? " (정답지만 따로 올릴 때는 '출처'를 문제 올릴 때와 똑같이 적어야 맞춰 넣을 수 있어요.)" : "");
      }
      setIngestLog(
        (stopRef.current ? "멈춤 · " : "인식 끝 · ") +
          `문제 ${found}개를 찾았어요. 아래 확인 목록에서 저장할 문제만 골라 "저장"을 누르세요.` +
          answerNote +
          (failed.length
            ? ` 실패한 쪽: ${failed.join(", ")}(이유: ${failReason || "알 수 없음"}) — 시작·끝 쪽을 그 쪽으로 맞추고 같은 파일을 다시 올리면 그 쪽만 읽어요.`
            : "") +
          (failedAns.length ? ` 정답·해설에서 못 읽은 쪽: ${failedAns.join(", ")}.` : "")
      );
    } catch (e) {
      setIngestLog(`${e instanceof Error ? e.message : "오류"} · 찾은 문제 ${found}개는 확인 목록에 있어요`);
    } finally {
      setIngesting(false);
    }
  }

  // 확인 목록에서 고른 문항만 한 문항씩 저장(문제 + 원본·그림). 저장된 것은 확인 목록에서 빠진다
  async function saveDrafts() {
    const targets = drafts.filter((d) => d.checked);
    if (targets.length === 0) return;
    const stillDrawing = targets.filter((d) => d.redraw?.status === "drawing").length;
    if (
      stillDrawing > 0 &&
      !confirm(`아직 그림을 그리는 중인 문제가 ${stillDrawing}개 있어요.
지금 저장하면 그 문제는 원본 그림만 저장돼요(나중에 문제은행에서 다시 그릴 수 있어요). 저장할까요?`)
    )
      return;
    setSavingDrafts(true);
    let ok = 0;
    const errors: string[] = [];
    const savedIds: string[] = [];
    const noAnswerIds: string[] = [];
    try {
      for (const d of targets) {
        setIngestLog(`저장 중 ${ok + errors.length + 1}/${targets.length}`);
        const res = await fetch("/api/math-problems/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source: d.source || undefined,
            sourceType: d.sourceType,
            grade: d.grade || undefined,
            page: d.page,
            problem: {
              number: d.number ?? undefined,
              problemLatex: d.problemLatex,
              solution: d.solution ?? undefined,
              unit: d.unit ?? undefined,
              difficulty: d.difficulty ?? undefined,
            },
            crop: d.crop ?? undefined,
            figure: d.figure ?? undefined,
            figureRedraw: d.redraw?.status === "done" && d.redraw.svg ? d.redraw.svg : undefined,
            useFigureRedraw: d.redraw?.status === "done" && d.redraw.use,
            answer: d.answer || undefined,
          }),
        });
        if (res.ok) {
          ok++;
          const saved = await res.json().catch(() => ({}));
          if (saved?.problem?.id && !saved.problem.typeCode) savedIds.push(saved.problem.id);
          if (saved?.problem?.id && !saved.problem.answer) noAnswerIds.push(saved.problem.id);
          setDrafts((list) => list.filter((x) => x.key !== d.key));
        } else {
          const r = await res.json().catch(() => ({}));
          errors.push(`${d.page}쪽 #${d.number ?? "?"}: ${r.error || "저장 실패"}`);
        }
      }
      const savedMsg =
        `문제 ${ok}개를 은행에 저장했어요.` + (errors.length ? ` 저장 못 한 문제 ${errors.length}개(확인 목록에 남김): ${errors.slice(0, 3).join(" / ")}` : "");
      // 저장한 문제에 AI가 유형을 붙인다(실패해도 저장은 그대로, 학습지 만들기에서 다시 붙일 수 있음)
      let logBase = savedMsg; // 다음 안내가 이어 붙는 앞부분
      if (savedIds.length) {
        setIngestLog(`${savedMsg} AI가 유형을 붙이는 중...`);
        try {
          const r = await runAutoType({ ids: savedIds, onProgress: (done, left) => setIngestLog(`${savedMsg} AI가 유형을 붙이는 중... ${done}개 완료, ${left}개 남음`) });
          logBase = `${savedMsg} 유형 ${r.updated}개 붙임${r.failed ? `, ${r.failed}개는 못 찾음(고치기에서 골라 주세요)` : ""}.`;
        } catch (e) {
          logBase = `${savedMsg} 유형은 못 붙였어요(${e instanceof Error ? e.message : "오류"}). 학습지 만들기 1단계에서 다시 붙일 수 있어요.`;
        }
        setIngestLog(logBase);
      } else setIngestLog(savedMsg);
      // 정답지가 없던 문제는 AI가 두 번 따로 풀어 답이 같을 때만 넣는다(그림 문제는 건너뜀)
      if (noAnswerIds.length) {
        const before = logBase;
        try {
          const r = await runAutoAnswer({ ids: noAnswerIds, onProgress: (done, left) => setIngestLog(`${before} AI가 정답을 푸는 중... ${done}개 채움, ${left}개 남음`) });
          setIngestLog(
            `${before} AI 풀이로 정답 ${r.filled}개 채움(확인 권장)` +
              (r.failed ? `, ${r.failed}개는 두 풀이가 달라 비워 둠` : "") +
              (r.figure ? `, 그림 문제 ${r.figure}개는 직접 입력` : "") +
              "."
          );
        } catch (e) {
          setIngestLog(`${before} 정답은 못 채웠어요(${e instanceof Error ? e.message : "오류"}).`);
        }
      }
      await load();
    } finally {
      setSavingDrafts(false);
    }
  }

  function discardDrafts(onlyUnchecked: boolean) {
    const n = onlyUnchecked ? drafts.filter((d) => !d.checked).length : drafts.length;
    if (n === 0) return;
    if (!confirm(`확인 목록에서 문제 ${n}개를 버릴까요? (은행에는 저장되지 않아요)`)) return;
    setDrafts((list) => (onlyUnchecked ? list.filter((d) => d.checked) : []));
  }

  async function remove(id: string) {
    if (!confirm("이 문제를 은행에서 삭제할까요?")) return;
    const res = await fetch(`/api/math-problems/${id}`, { method: "DELETE" });
    if (res.ok) {
      setSelected((s) => s.filter((x) => x !== id));
      await load();
    } else {
      alert((await res.json().catch(() => ({}))).error || "삭제 실패");
    }
  }

  // 고른 문제 한꺼번에 삭제(잘못 올린 문제지 정리 등). 학습지에 쓰인 문제는 서버가 남긴다
  const [bulkDeleting, setBulkDeleting] = useState(false);
  async function removeSelected() {
    if (selected.length === 0) return;
    if (!confirm(`고른 문제 ${selected.length}개를 은행에서 삭제할까요?
잘라 둔 그림도 함께 지워지고 되돌릴 수 없어요.
(학습지에 쓰인 문제는 남겨 둬요)`)) return;
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/math-problems/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selected }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return alert(d.error || "삭제 실패");
      const kept: { id: string; worksheets: string[] }[] = d.kept ?? [];
      const titles = [...new Set(kept.flatMap((k) => k.worksheets))];
      alert(
        `문제 ${d.removed}개를 삭제했어요.` +
          (kept.length ? `
학습지에 쓰인 ${kept.length}개는 남겨 두고 선택에 그대로 둘게요: ${titles.slice(0, 5).join(", ")}${titles.length > 5 ? " 외" : ""}` : "")
      );
      // 남긴 문제만 선택에 남긴다(어느 것인지 바로 보이게)
      setSelected(kept.map((k) => k.id));
      await load();
    } finally {
      setBulkDeleting(false);
    }
  }

  async function removeFigure(id: string) {
    if (!confirm("이 문제의 그림을 뺄까요? (잘못 잘렸을 때)")) return;
    const res = await fetch(`/api/math-problems/${id}/images`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ figure: null }),
    });
    if (res.ok) await load();
  }

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  const visibleIds = problems.map((p) => p.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.includes(id));

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">수학 문제 은행</h2>
        <p className="text-sm text-gray-500 mt-1">
          기출·교재 PDF나 사진을 올리면 쪽마다 AI가 문항을 나누고 수식을 인식합니다. 확인 목록에서 고른 문제만 저장돼요. 그래프·도형은 그림으로 잘라 함께
          저장해요. 문제를 골라 학습지를 만들고 2분할·4분할로 인쇄할 수 있습니다.
        </p>
      </div>

      {/* 업로드 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-3">
        <h3 className="font-semibold text-gray-800">문제 업로드</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <input
            id="mb-source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="출처 (예: 2025학년도 9월 평가원 모의평가 미적분)"
            title="평가원 모의평가·수능은 입시 학년도로(2025학년도 수능 = 2024년 11월 시행), 교육청 학력평가는 시행 연도로 적어요"
            className="col-span-2 border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
          <select
            id="mb-source-type"
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="기출">기출</option>
            <option value="교재">교재 (학생 앱 비공개)</option>
            <option value="자작">자작</option>
          </select>
          <select
            id="mb-grade"
            value={uploadGrade}
            onChange={(e) => setUploadGrade(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">학년 자동</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
        <p className="text-xs text-gray-500" data-testid="source-hint">
          출처는 한 가지 모양으로 적어 주세요. 예: <b>2025학년도 수능 미적분</b>, <b>2025학년도 9월 평가원 모의평가 수학</b>,{" "}
          <b>2024년 3월 고3 교육청 학력평가</b>. 평가원·수능은 <b>입시 학년도</b>(2025학년도 수능 = 2024년 11월 시행), 교육청 학력평가는 <b>시행 연도</b>로 적어요.
          정답지를 따로 올릴 때도 출처가 똑같아야 정답이 맞게 들어가요.
        </p>
        <div className="flex items-center gap-3 flex-wrap text-sm" data-testid="extract-mode">
          <span className="text-gray-700">AI 인식</span>
          {(
            [
              ["accurate", "정확", "쪽당 약 15~20원"],
              ["saver", "절약(시험 중)", "쪽당 약 1~2원 · 수식이 틀리면 정확으로 다시"],
            ] as const
          ).map(([v, label, note]) => (
            <label key={v} className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="extract-mode"
                value={v}
                checked={extractMode === v}
                disabled={ingesting}
                onChange={() => {
                  setExtractMode(v);
                  try {
                    localStorage.setItem(EXTRACT_MODE_KEY, v);
                  } catch {}
                }}
              />
              <b className="font-medium">{label}</b>
              <span className="text-xs text-gray-500">{note}</span>
            </label>
          ))}
          <span className="text-xs text-gray-400">실제 금액은 관리 → AI 사용량에서 모델별로 비교</span>
        </div>
        <p className="text-xs text-gray-500">정답·해설 PDF가 따로 있으면 <b>먼저 &quot;+ 정답·해설 PDF 함께 넣기&quot;로 고른 뒤</b> 문제 PDF를 올리세요. 번호를 맞춰 정답을 미리 넣어 둬요.</p>
        <div className="flex items-center gap-3 flex-wrap">
          <label className={`inline-flex items-center gap-1 px-3 py-2 text-sm rounded-lg border cursor-pointer ${answerFile ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}>
            {answerFile ? `정답·해설: ${answerFile.name}` : "+ 정답·해설 PDF 함께 넣기(선택)"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              className="hidden"
              disabled={ingesting}
              data-testid="answer-file"
              onChange={(e) => {
                setAnswerFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
          </label>
          {answerFile && !ingesting && (
            <button onClick={() => setAnswerFile(null)} className="text-xs text-gray-500 hover:text-red-600" aria-label="정답·해설 파일 빼기">
              ✕ 빼기
            </button>
          )}
          <label
            className={`inline-block px-4 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
              ingesting ? "bg-emerald-200 text-emerald-600" : "bg-emerald-700 text-white hover:bg-emerald-800"
            }`}
          >
            {ingesting ? "수집 중..." : "📷 문제 PDF/사진 업로드"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              className="hidden"
              disabled={ingesting}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
                e.target.value = "";
              }}
            />
          </label>
          <span className="flex items-center gap-1 text-xs text-gray-500">
            <input
              id="mb-page-from"
              value={pageFrom}
              onChange={(e) => setPageFrom(e.target.value.replace(/\D/g, ""))}
              placeholder="처음"
              inputMode="numeric"
              disabled={ingesting}
              className="w-14 border border-gray-300 rounded-lg px-2 py-1.5 text-xs"
              aria-label="시작 쪽"
            />
            쪽부터
            <input
              id="mb-page-to"
              value={pageTo}
              onChange={(e) => setPageTo(e.target.value.replace(/\D/g, ""))}
              placeholder="끝"
              inputMode="numeric"
              disabled={ingesting}
              className="w-14 border border-gray-300 rounded-lg px-2 py-1.5 text-xs"
              aria-label="끝 쪽"
            />
            쪽까지 (비우면 전체)
          </span>
          {ingesting && (
            <button
              onClick={() => (stopRef.current = true)}
              className="px-3 py-2 text-sm rounded-lg border border-gray-300 hover:bg-gray-50"
            >
              이번 쪽까지만 하고 멈추기
            </button>
          )}
        </div>
        <p className="text-xs text-gray-400">
          올리면 바로 저장되지 않고 아래 &quot;확인 목록&quot;에 모여요. 저장할 문제만 골라 저장을 누르세요.
        </p>
        {ingestLog && <p className="text-xs text-gray-600">{ingestLog}</p>}
      </div>

      {/* 확인 목록: 인식했지만 아직 저장 안 한 문제 */}
      {drafts.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border-2 border-purple-200">
          <div className="p-4 border-b border-purple-100 flex items-center gap-3 flex-wrap">
            <span className="font-semibold text-gray-800">
              확인 목록 · {drafts.length}문제 중 {drafts.filter((d) => d.checked).length}개 고름
            </span>
            <button
              onClick={() => {
                const all = drafts.every((d) => d.checked);
                setDrafts((list) => list.map((d) => ({ ...d, checked: !all })));
              }}
              className="text-xs text-purple-700 hover:text-purple-900"
            >
              {drafts.every((d) => d.checked) ? "모두 해제" : "모두 고르기"}
            </button>
            {drafts.some((d) => d.gradeGuess && d.grade && d.gradeGuess !== d.grade) && (
              <button
                onClick={() => setDrafts((list) => list.map((d) => (d.gradeGuess && d.grade !== d.gradeGuess ? { ...d, grade: d.gradeGuess } : d)))}
                className="text-xs px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
              >
                학년이 단원과 다른 {drafts.filter((d) => d.gradeGuess && d.grade && d.gradeGuess !== d.grade).length}문제 모두 단원 학년으로 바꾸기
              </button>
            )}
            <span className="ml-auto flex items-center gap-2">
              <button
                onClick={() => discardDrafts(false)}
                disabled={savingDrafts || ingesting}
                className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 disabled:opacity-50"
              >
                모두 버리기
              </button>
              {drafts.some((d) => !d.checked) && (
                <button
                  onClick={() => discardDrafts(true)}
                  disabled={savingDrafts || ingesting}
                  className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                >
                  안 고른 {drafts.filter((d) => !d.checked).length}개 버리기
                </button>
              )}
              <button
                onClick={saveDrafts}
                disabled={savingDrafts || ingesting || !drafts.some((d) => d.checked)}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingDrafts ? "저장 중..." : ingesting ? "인식이 끝나면 저장" : `고른 ${drafts.filter((d) => d.checked).length}개 저장`}
              </button>
            </span>
          </div>
          <ul className="divide-y divide-gray-100 max-h-[70vh] overflow-y-auto">
            {drafts.map((d) => (
              <li key={d.key} className={`p-4 space-y-2 ${d.checked ? "bg-purple-50/40" : "opacity-60"}`}>
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  <input
                    type="checkbox"
                    checked={d.checked}
                    onChange={() => setDrafts((list) => list.map((x) => (x.key === d.key ? { ...x, checked: !x.checked } : x)))}
                    className="mr-1"
                    aria-label="저장할 문제로 고르기"
                  />
                  <span className="text-gray-500">
                    {d.page}쪽 #{d.number ?? "?"}
                  </span>
                  {d.grade ? (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{d.grade}</span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">학년 모름</span>
                  )}
                  {d.unit && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{d.unit}</span>}
                  {d.gradeGuess && d.grade && d.gradeGuess !== d.grade && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      학년 확인 필요: 고른 학년은 {d.grade}인데 단원으로 보면 {d.gradeGuess}{" "}
                      <button
                        type="button"
                        className="underline font-medium"
                        onClick={() => setDrafts((ds) => ds.map((x) => (x.key === d.key ? { ...x, grade: d.gradeGuess! } : x)))}
                      >
                        {d.gradeGuess}로 바꾸기
                      </button>
                    </span>
                  )}
                  {d.difficulty && <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-600">{difficultyLabelOf(d.difficulty)}</span>}
                  {d.answer && <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">정답 <MathText text={answerView(d.answer)} /> (정답지)</span>}
                  {d.answer && d.answerCheck && (
                    <span
                      className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200"
                      title="빠른정답과 해설에 적힌 답이 서로 달라 빠른정답의 답을 넣었어요. 해설과 비교해 보고 틀리면 저장 뒤 고치기에서 바꾸세요."
                    >
                      정답 확인 필요: 빠른정답과 해설 답이 다름
                    </span>
                  )}
                  {d.solution && <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">해설 있음</span>}
                  {d.duplicate && (
                    <span
                      className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200"
                      title={
                        d.figure
                          ? "글이 같은 문제가 문제은행에 있어 빼 두었어요. 그림 속 숫자가 다르면 쌍둥이 문제이니 체크해서 저장하세요."
                          : "문제은행에 이미 같은 문제가 있어 저장할 문제에서 빼 두었어요. 그래도 저장하려면 체크하세요."
                      }
                    >
                      {d.figure ? "글이 같은 문제 있음" : "이미 있는 문제"}: {d.duplicate.label}
                      {d.figure && " · 그림 숫자가 다르면 쌍둥이라 체크해서 저장"}
                    </span>
                  )}
                  {d.figureIssues && d.figureIssues.length > 0 && (
                    <span
                      className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200"
                      title="그림을 자동으로 자른 결과가 애매해요. 원본과 비교해 보고 필요하면 '그림 다시 자르기'로 고치세요."
                    >
                      그림 확인 필요: {d.figureIssues.map((i) => FIGURE_ISSUE_TEXT[i]).join(", ")}
                    </span>
                  )}
                  {d.crop && (
                    <button onClick={() => setDraftCropping(d.key)} className="text-gray-500 hover:text-gray-800">
                      {d.figure ? "그림 다시 자르기" : "그림 넣기"}
                    </button>
                  )}
                  {d.figure && (
                    <button
                      onClick={() =>
                        setDrafts((ds) => ds.map((x) => (x.key === d.key ? { ...x, figure: null, redraw: undefined, figureIssues: [] } : x)))
                      }
                      className="text-gray-500 hover:text-gray-800"
                    >
                      그림 빼기
                    </button>
                  )}
                  {d.crop && (
                    <button
                      onClick={() => setDraftOriginal((s) => ({ ...s, [d.key]: !s[d.key] }))}
                      className="ml-auto text-gray-500 hover:text-gray-800"
                    >
                      {draftOriginal[d.key] ? "원본 닫기" : "원본 보기"}
                    </button>
                  )}
                </div>
                <div className="text-sm text-gray-800 leading-relaxed">
                  <MathText text={d.problemLatex} />
                </div>
                {d.figure && (
                  <FigureRedrawPanel
                    originalSrc={`data:${d.figure.mime};base64,${d.figure.base64}`}
                    redrawSrc={d.redraw?.svg ? svgDataUrl(d.redraw.svg) : null}
                    status={d.redraw?.status ?? "idle"}
                    error={d.redraw?.error}
                    useRedraw={!!d.redraw?.use}
                    onToggleUse={(v) => patchDraftRedraw(d.key, { use: v })}
                    onRedraw={(note) => redrawDraft(d.key, d.figure!, d.problemLatex, note)}
                  />
                )}
                {draftOriginal[d.key] && d.crop && (
                  <div className="border border-dashed border-gray-300 rounded p-2">
                    <p className="text-xs text-gray-400 mb-1">원본(인식이 맞는지 비교용)</p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`data:${d.crop.mime};base64,${d.crop.base64}`} alt="원본 문제" className="max-h-96" />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 필터 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 flex flex-wrap gap-2 items-center">
        <button
          onClick={() => setFFav((v) => !v)}
          aria-pressed={fFav}
          className={`px-2.5 py-1.5 text-xs rounded-lg border ${fFav ? "border-amber-400 bg-amber-50 text-amber-800 font-semibold" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
        >
          ★ 내 즐겨찾기만
        </button>
        <select value={fGrade} onChange={(e) => setFGrade(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs">
          <option value="">학년 전체</option>
          {facets.grades.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <select value={fUnit} onChange={(e) => setFUnit(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs">
          <option value="">단원 전체</option>
          {facets.units.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <select value={fKind} onChange={(e) => setFKind(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs">
          <option value="">출처 종류 전체</option>
          {SOURCE_TYPES.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <select value={fSource} onChange={(e) => setFSource(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs">
          <option value="">출처 전체</option>
          {facets.sources.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={fDiff} onChange={(e) => setFDiff(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs">
          <option value="">난이도 전체</option>
          {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <MathTypePicker value={fType} onChange={setFType} mode="filter" compact />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && load()}
          placeholder="문제 검색 후 Enter"
          className="flex-1 min-w-[140px] border border-gray-300 rounded-lg px-3 py-1.5 text-xs"
        />
      </div>

      {/* 목록 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-4 border-b border-gray-100 flex items-center gap-3">
          <span className="font-semibold text-gray-800">문제 {loading ? "" : `(${problems.length})`}</span>
          {problems.length > 0 && (
            <button
              onClick={() =>
                setSelected((s) =>
                  allVisibleSelected ? s.filter((id) => !visibleIds.includes(id)) : [...s, ...visibleIds.filter((id) => !s.includes(id))]
                )
              }
              className="text-xs text-emerald-700 hover:text-emerald-900"
            >
              {allVisibleSelected ? "보이는 문제 선택 해제" : "보이는 문제 모두 선택"}
            </button>
          )}
          <button
            onClick={() => setGradeCheck(true)}
            className="ml-auto text-xs text-gray-500 hover:text-gray-800"
            title="단원과 학년·유형이 안 맞는 문제(예: 고1로 저장된 중2 문제)를 찾아 한꺼번에 고칩니다"
          >
            학년·유형 점검
          </button>
          <button
            onClick={() => setBulkCheck(true)}
            className="text-xs text-gray-500 hover:text-gray-800"
            title="그림이 비었거나 글이 섞였거나 잘린 문제를 찾아 한꺼번에 고칩니다"
          >
            그림 일괄 점검
          </button>
        </div>
        {loading ? (
          <div className="p-8 text-center text-gray-400">불러오는 중...</div>
        ) : problems.length === 0 ? (
          <div className="p-8 text-center text-gray-400">
            {fFav ? "즐겨찾는 문제가 없어요. 문제 옆 ☆를 눌러 모아 두세요." : "문제가 없습니다. 위에서 업로드하세요."}
          </div>
        ) : (
          <ul className="space-y-3 p-3 bg-gray-50">
            {problems.map((p) => {
              const isSel = selected.includes(p.id);
              return (
                <li key={p.id}>
                  <ProblemCard
                    problem={p}
                    showFigure={false}
                    highlight={isSel}
                    lead={
                      <>
                        <input
                          type="checkbox"
                          id={`sel-${p.id}`}
                          checked={isSel}
                          onChange={() => toggle(p.id)}
                          className="accent-emerald-700"
                          aria-label="학습지에 담기"
                        />
                        <FavoriteStar on={fav.ids.has(p.id)} onToggle={() => fav.toggle(p.id)} />
                        {isSel && <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-xs">{selected.indexOf(p.id) + 1}번</span>}
                      </>
                    }
                    actions={
                      <>
                        <button onClick={() => setEditing(p)} className="text-emerald-700 hover:text-emerald-900">
                          고치기
                        </button>
                        <button
                          onClick={() => setLectureFor(p)}
                          className={p.lectureVideoId ? "text-sky-700 font-semibold hover:text-sky-900" : "text-gray-500 hover:text-gray-800"}
                          title={p.lectureVideoId ? "붙은 해설강의를 보거나 바꿔요" : "이 문제에 해설강의 영상을 넣어요"}
                        >
                          {p.lectureVideoId ? "▶ 해설강의" : "해설강의 넣기"}
                        </button>
                        {(() => {
                          const can = canMakeVariant(p);
                          return (
                            <button
                              onClick={() => can.ok && setVariantOpen((s) => ({ ...s, [p.id]: !s[p.id] }))}
                              disabled={!can.ok}
                              title={can.ok ? (p.figureImageId ? "AI가 숫자를 바꾼 변형 문제와 새 그림을 만들어요" : "AI가 숫자·구조를 바꾼 변형 문제를 만들어요") : can.reason}
                              className="text-violet-700 hover:text-violet-900 disabled:text-gray-300 disabled:cursor-not-allowed"
                            >
                              {variantOpen[p.id] ? "변형 닫기" : "AI 변형"}
                            </button>
                          );
                        })()}
                        {p.cropImageId && (
                          <button onClick={() => setShowOriginal((s) => ({ ...s, [p.id]: !s[p.id] }))} className="text-gray-500 hover:text-gray-800">
                            {showOriginal[p.id] ? "원본 닫기" : "원본 보기"}
                          </button>
                        )}
                        {p.cropImageId && (
                          <button onClick={() => setCropping(p)} className="text-gray-500 hover:text-gray-800">
                            {p.figureImageId ? "그림 다시 자르기" : "그림 넣기"}
                          </button>
                        )}
                        {p.figureImageId && (
                          <button onClick={() => removeFigure(p.id)} className="text-gray-500 hover:text-gray-800">
                            그림 빼기
                          </button>
                        )}
                        <button onClick={() => remove(p.id)} className="text-red-400 hover:text-red-600">
                          삭제
                        </button>
                      </>
                    }
                    side={
                      <>
                        {p.grade && <span className="w-full text-center rounded bg-blue-50 text-blue-600 px-1">{p.grade}</span>}
                        {p.variantOfId && (
                          <span className="w-full text-center rounded bg-violet-100 text-violet-800 px-1 leading-tight" title="AI가 만든 변형 문제">
                            AI {VARIANT_KIND_LABEL[(p.variantKind as VariantKind) ?? "number"] ?? "변형"}
                            {p.variantCheck ? ` · ${SAVED_CHECK_LABEL[p.variantCheck as SavedVariantCheck] ?? ""}` : ""}
                          </span>
                        )}
                        {hiddenFromStudents(p.sourceType) && (
                          <span
                            className="w-full text-center rounded bg-gray-800 text-white px-1 leading-tight"
                            title="시판 교재 문제라 학생 앱에는 본문·그림이 보이지 않아요. 학생은 종이로 풀고 답만 입력해요."
                          >
                            학생 앱 비공개
                          </span>
                        )}
                      </>
                    }
                    footer={
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-500">
                        {p.source && <span className="text-amber-700">{p.source}</span>}
                        {p.number != null && (
                          <span className="text-gray-400">
                            {p.sourcePage ? `${p.sourcePage}쪽 ` : ""}#{p.number}
                          </span>
                        )}
                        {p.typeCode && <span className="font-mono text-gray-400">{p.typeCode}</span>}
                        {p.answer ? (
                          <span className="ml-auto">
                            정답: <MathText text={answerView(p.answer)} />
                            {p.answerSource && (
                              <span className={`ml-1.5 px-1 rounded ${p.answerSource === "AI풀이" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-500"}`}>
                                {ANSWER_SOURCE_LABEL[p.answerSource as AnswerSource] ?? p.answerSource}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="ml-auto text-gray-300">정답 없음</span>
                        )}
                      </div>
                    }
                  >
                    {p.figureImageId && (
                      <FigureRedrawPanel
                        originalSrc={`/api/math-images/${p.figureImageId}`}
                        redrawSrc={p.figureRedrawImageId ? `/api/math-images/${p.figureRedrawImageId}` : null}
                        status={bankRedraw[p.id]?.status ?? (p.figureRedrawImageId ? "done" : "idle")}
                        error={bankRedraw[p.id]?.error}
                        useRedraw={p.useFigureRedraw && !!p.figureRedrawImageId}
                        onToggleUse={(v) => setUseRedraw(p.id, v)}
                        onRedraw={(note) => redrawSaved(p.id, note)}
                      />
                    )}
                    {variantOpen[p.id] && <VariantPanel problemId={p.id} originalLatex={p.problemLatex} originalFigureId={effectiveFigureId(p)} onSaved={() => load(true)} />}
                    {showOriginal[p.id] && p.cropImageId && (
                      <div className="border border-dashed border-gray-300 rounded p-2">
                        <p className="text-xs text-gray-400 mb-1">원본(인식이 맞는지 비교용)</p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/math-images/${p.cropImageId}`} alt="원본 문제" className="max-h-96" loading="lazy" />
                      </div>
                    )}
                  </ProblemCard>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* 선택 바 */}
      {selected.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-gray-200 shadow-lg">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
            <span className="text-sm font-medium text-gray-800">{selected.length}개 선택</span>
            <button onClick={() => setSelected([])} className="text-xs text-gray-500 hover:text-gray-800">
              선택 비우기
            </button>
            <button
              onClick={removeSelected}
              disabled={bulkDeleting}
              className="text-xs px-3 py-1.5 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 disabled:opacity-50"
            >
              {bulkDeleting ? "삭제 중..." : `선택한 ${selected.length}개 삭제`}
            </button>
            <button
              // 고른 문제(순서 그대로)는 이 컴퓨터에 저장돼 있어 구성 화면이 이어 받는다
              onClick={() => router.push("/worksheets/new?from=bank")}
              className="ml-auto px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
            >
              학습지 만들기
            </button>
          </div>
        </div>
      )}

      {lectureFor && (
        <LectureDialog
          problemId={lectureFor.id}
          title={[lectureFor.source, lectureFor.sourcePage ? `${lectureFor.sourcePage}쪽` : "", lectureFor.label || (lectureFor.number ? `${lectureFor.number}번` : "")].filter(Boolean).join(" ")}
          onClose={() => setLectureFor(null)}
          onChanged={(v) => setProblems((list) => list.map((x) => (x.id === lectureFor.id ? { ...x, lectureVideoId: v } : x)))}
        />
      )}
      {editing && (
        <MathProblemEditor problem={editing} units={facets.units} onClose={() => setEditing(null)} onSaved={load} />
      )}

      {draftCropping &&
        (() => {
          const d = drafts.find((x) => x.key === draftCropping);
          if (!d?.crop) return null;
          return (
            <FigureCropper
              imageSrc={`data:${d.crop.mime};base64,${d.crop.base64}`}
              onSave={async (figure) =>
                setDrafts((ds) => ds.map((x) => (x.key === d.key ? { ...x, figure, redraw: undefined, figureIssues: [] } : x)))
              }
              onClose={() => setDraftCropping(null)}
            />
          );
        })()}

      {bulkCheck && <FigureBulkCheck onClose={() => setBulkCheck(false)} onSaved={load} />}
      {gradeCheck && <GradeBulkCheck onClose={() => setGradeCheck(false)} onSaved={load} />}

      {cropping?.cropImageId && (
        <FigureCropper
          imageSrc={`/api/math-images/${cropping.cropImageId}`}
          onSave={async (figure) => {
            const res = await fetch(`/api/math-problems/${cropping.id}/images`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ figure }),
            });
            if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "저장 실패");
            load();
          }}
          onClose={() => setCropping(null)}
        />
      )}
    </div>
  );
}
