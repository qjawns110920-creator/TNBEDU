"use client";

// 학습지 인쇄 화면. 두 가지 모양:
// - 시험지형 2단: 문제가 왼쪽 단 → 오른쪽 단 → 다음 쪽으로 이어진다. 문제 높이를 재서 단·쪽 경계에서 잘리지 않게 배치.
// - 학습지형: 한 쪽을 2칸·4칸으로 나눠 문제마다 풀이 공간을 준다.
// 쪽 크기는 mm로 고정해, 어느 컴퓨터에서 "인쇄 / PDF로 저장"해도 같은 모양이 나온다.
// 디자인(D 교재형·J 라인형·O 상자형)과 색(12가지)은 위에서 고르고 브라우저에 기억한다.
import { use, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { packColumns, type PackResult } from "@/lib/print-layout";
import { COLORS, DEFAULT_COLOR, DEFAULT_DESIGN, DESIGNS, colorOf, colorVars, isDesign, sheetUnit, type DesignId } from "@/lib/print-design";
import { DESIGN_CSS } from "@/components/print/design-css";
import { AnswerGrid, FirstHeader, Footer, isLeftPage, NextHeader, SolutionList, Thumb } from "@/components/print/WorksheetDesign";
import ProblemBody from "@/components/print/ProblemBody";
import AnswerSheetPages, { ANSWER_SHEET_CSS } from "@/components/print/AnswerSheet";

interface PrintItem {
  number: number;
  answer: string;
  points: number;
  choicesCount: number | null;
  problemLatex: string | null;
  figureImageId: string | null;
  solution: string | null;
  typeName: string | null;
  courseName: string | null;
  unitNo: number | null;
  unitName: string | null;
}
interface PrintData {
  worksheet: { id: string; title: string; grade: string | null; source: string | null };
  items: PrintItem[];
}

type Layout = "exam" | 2 | 4;
type Spacing = "narrow" | "normal" | "wide";

// 브라우저에 기억해 두는 설정(못 읽으면 기본값)
const LAYOUT_KEY = "worksheet-print-layout";
const ACADEMY_KEY = "worksheet-print-academy";
const SPACING_KEY = "worksheet-print-spacing";
const DESIGN_KEY = "worksheet-print-design";
const COLOR_KEY = "worksheet-print-color";
const MIRROR_KEY = "worksheet-print-mirror";
const DEFAULT_ACADEMY = "T&BEDU 수학";

// A4 세로(210×297mm). 위아래 여백 12mm는 프린터(@page)가, 좌우 12mm는 종이 안쪽 여백으로 →
// 쓰는 면 186×273mm. 좌우 여백을 종이 안에 두는 까닭: D 교재형 견출지를 종이 오른쪽 끝에 붙이려고.
const PAPER_W_MM = 210;
const SIDE_MM = 12;
const PAGE_W_MM = PAPER_W_MM - SIDE_MM * 2;
const PAGE_H_MM = 297 - 24;
// 머리말 높이(아래 여백 4mm 포함): 첫 쪽은 디자인마다, 다음 쪽은 같게. 꼬리말(쪽 번호) 8mm
const FIRST_HEADER_MM: Record<DesignId, number> = { D: 35, J: 38, O: 35 };
const NEXT_HEADER_MM = 13;
const FOOTER_MM = 8;
const HEADER_GAP_MM = 4;
// 단 사이 8mm
const COL_GAP_MM = 8;
const COL_W_MM = (PAGE_W_MM - COL_GAP_MM) / 2;
const SPACING_MM: Record<Spacing, number> = { narrow: 8, normal: 25, wide: 50 };
const SPACING_LABEL: Record<Spacing, string> = { narrow: "좁게", normal: "보통", wide: "넓게" };

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

function readSetting(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function saveSetting(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* 저장 못 해도 동작 */
  }
}

export default function WorksheetPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sheet?: string }>;
}) {
  const { id } = use(params);
  const sp = use(searchParams);
  // 답안지만 뽑기(학생이 답만 표시하는 종이). 목록 ⋮ '답안지 인쇄'는 ?sheet=answers로 바로 연다
  const [sheetOnly, setSheetOnly] = useState(sp.sheet === "answers");
  const [data, setData] = useState<PrintData | null>(null);
  const [error, setError] = useState("");
  const [layout, setLayout] = useState<Layout>("exam");
  const [spacing, setSpacing] = useState<Spacing>("normal");
  const [academy, setAcademy] = useState(DEFAULT_ACADEMY);
  const [design, setDesign] = useState<DesignId>(DEFAULT_DESIGN);
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [withAnswers, setWithAnswers] = useState(true);
  const [withSolutions, setWithSolutions] = useState(true); // 기본: 문제 → 빠른답지 → 해설지를 한 PDF로
  // 양면 인쇄: 짝수 쪽(책의 왼쪽 쪽)은 쪽 번호·견출지를 왼쪽 끝에 → 펼쳤을 때 늘 바깥쪽
  const [mirror, setMirror] = useState(false);
  const [overflow, setOverflow] = useState<number[]>([]);
  const sheetRef = useRef<HTMLDivElement>(null);

  // 시험지형 배치: 숨긴 칸에서 문제 높이를 잰 뒤 단·쪽에 나눈다
  const measureRef = useRef<HTMLDivElement>(null);
  const mmRef = useRef<HTMLDivElement>(null);
  const [pack, setPack] = useState<PackResult | null>(null);
  const [measureTick, setMeasureTick] = useState(0);
  const remeasure = useCallback(() => setMeasureTick((n) => n + 1), []);

  useEffect(() => {
    fetch(`/api/worksheets/${id}/print`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "학습지를 불러오지 못했어요.");
        // 지난번 설정을 기억(브라우저 저장소 — 못 읽으면 기본값)
        const l = readSetting(LAYOUT_KEY);
        if (l === "exam") setLayout("exam");
        else if (l === "2" || l === "4") setLayout(Number(l) as 2 | 4);
        const sp = readSetting(SPACING_KEY);
        if (sp === "narrow" || sp === "normal" || sp === "wide") setSpacing(sp);
        const a = readSetting(ACADEMY_KEY);
        if (a !== null) setAcademy(a);
        const dz = readSetting(DESIGN_KEY);
        if (isDesign(dz)) setDesign(dz);
        const c = readSetting(COLOR_KEY);
        if (c) setColor(colorOf(c).id);
        setMirror(readSetting(MIRROR_KEY) === "1");
        setData(d);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "오류"));
  }, [id]);

  const printable = data?.items.filter((it) => it.problemLatex) ?? [];
  // 배점이 모두 같으면 [n점]을 쓰지 않는다
  const showPoints = new Set(printable.map((it) => it.points)).size > 1;

  // 글꼴(수식 포함)을 다 받은 뒤 한 번 더 잰다
  useEffect(() => {
    if (!data) return;
    let alive = true;
    document.fonts?.ready.then(() => alive && remeasure());
    return () => {
      alive = false;
    };
  }, [data, remeasure]);

  useLayoutEffect(() => {
    if (layout !== "exam" || !data) return;
    const box = measureRef.current;
    const mm = mmRef.current?.getBoundingClientRect().height;
    if (!box || !mm) return;
    const pxPerMm = mm / 100;
    const heights = [...box.querySelectorAll<HTMLElement>("[data-measure]")].map((el) => el.getBoundingClientRect().height / pxPerMm);
    const gap = SPACING_MM[spacing];
    const res = packColumns(heights, PAGE_H_MM - NEXT_HEADER_MM - FOOTER_MM, gap, PAGE_H_MM - FIRST_HEADER_MM[design] - FOOTER_MM);
    setPack(res);
  }, [layout, data, spacing, measureTick, showPoints, design]);

  // 학습지형: 칸을 넘치는 문제 찾기(화면에서만 표시)
  const measureGrid = useCallback(() => {
    const cells = sheetRef.current?.querySelectorAll<HTMLElement>("[data-cell]") ?? [];
    const over: number[] = [];
    cells.forEach((c) => {
      const body = c.querySelector<HTMLElement>("[data-body]");
      if (body && body.scrollHeight > c.clientHeight - 2) over.push(Number(c.dataset.cell));
    });
    setOverflow(over);
  }, []);
  useEffect(() => {
    if (layout === "exam") return;
    const raf = requestAnimationFrame(measureGrid);
    return () => cancelAnimationFrame(raf);
  }, [data, layout, measureGrid, design]);

  function changeLayout(v: Layout) {
    setLayout(v);
    saveSetting(LAYOUT_KEY, String(v));
  }
  function changeSpacing(v: Spacing) {
    setSpacing(v);
    saveSetting(SPACING_KEY, v);
  }
  function changeAcademy(v: string) {
    setAcademy(v);
    saveSetting(ACADEMY_KEY, v);
  }
  function changeDesign(v: DesignId) {
    setDesign(v);
    saveSetting(DESIGN_KEY, v);
  }
  function changeColor(v: string) {
    setColor(v);
    saveSetting(COLOR_KEY, v);
  }
  function changeMirror(v: boolean) {
    setMirror(v);
    saveSetting(MIRROR_KEY, v ? "1" : "0");
  }

  if (error) {
    return (
      <div className="text-center py-12 space-y-3">
        <p className="text-gray-600">{error}</p>
        <Link href="/worksheets" className="text-sm text-blue-600 hover:underline">
          학습지 목록으로
        </Link>
      </div>
    );
  }
  if (!data) return <div className="text-center text-gray-400 py-12">불러오는 중...</div>;

  if (printable.length === 0 && !sheetOnly) {
    return (
      <div className="text-center py-12 space-y-3">
        <p className="text-gray-600">이 학습지는 외부 문제지로 등록해서 여기서 인쇄할 수 없어요. 문제은행으로 만든 학습지만 인쇄돼요.</p>
        {data.items.length > 0 && (
          <button onClick={() => setSheetOnly(true)} className="text-sm text-emerald-700 hover:underline block mx-auto">
            답안지(답만 표시하는 종이)는 뽑을 수 있어요 →
          </button>
        )}
        <Link href="/worksheets" className="text-sm text-blue-600 hover:underline">
          학습지 목록으로
        </Link>
      </div>
    );
  }

  const ws = data.worksheet;
  const gridPages = layout === "exam" ? [] : chunk(printable, layout);
  const firstH = FIRST_HEADER_MM[design];
  const headerH = (pi: number) => (pi === 0 ? firstH : NEXT_HEADER_MM);
  const bodyH = (pi: number) => PAGE_H_MM - headerH(pi) - FOOTER_MM;
  const cellH = (pi: number) => (layout === 4 ? bodyH(pi) / 2 : bodyH(pi));
  const unit = sheetUnit(printable, ws.grade);
  const paper = `ws-page pd pd-${design} bg-white shadow-md`;
  const paperStyle = { ...colorVars(color), width: `${PAPER_W_MM}mm`, padding: `0 ${SIDE_MM}mm`, boxSizing: "border-box" } as React.CSSProperties;
  const pageHeader = (pi: number) =>
    pi === 0 ? (
      <div style={{ marginBottom: `${HEADER_GAP_MM}mm` }}>
        <FirstHeader design={design} unit={unit} title={ws.title} academy={academy} totalPoints={totalPoints} heightMm={firstH - HEADER_GAP_MM} />
      </div>
    ) : (
      <div style={{ marginBottom: `${HEADER_GAP_MM}mm` }}>
        <NextHeader unit={unit} title={ws.title} academy={academy} page={pi + 1} total={totalPages} heightMm={NEXT_HEADER_MM - HEADER_GAP_MM} />
      </div>
    );
  const sheetItems = printable.map((it) => ({ number: it.number, answer: it.answer, solution: it.solution, typeName: it.typeName }));
  const problemPages = layout === "exam" ? pack?.pages.length ?? 0 : gridPages.length;
  // 쪽 번호는 문제 쪽만 센다(정답지·해설지는 따로 나눠 줄 때가 많다)
  const totalPages = problemPages;
  const tooTall = layout === "exam" ? (pack?.tooTall ?? []).map((i) => printable[i].number) : overflow;
  const totalPoints = printable.reduce((s, it) => s + it.points, 0);

  const btn = (on: boolean) =>
    `px-3 py-1.5 text-sm rounded-lg border ${on ? "bg-emerald-700 text-white border-emerald-700" : "border-gray-300 hover:bg-gray-50"}`;

  return (
    <div>
      <style>{`
        @page { size: A4; margin: 12mm 0; }
        .pd { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        ${DESIGN_CSS}
        ${ANSWER_SHEET_CSS}
        @media print {
          .ws-page { box-shadow: none !important; margin: 0 !important; break-after: page; }
          .ws-page:last-child { break-after: auto; }
          .ws-cell[data-over="true"] { outline: none !important; }
          .sol-item { break-inside: avoid; }
        }
      `}</style>

      {/* 조작 바 (인쇄 시 숨김) */}
      <div className="print:hidden space-y-3 mb-4 bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/worksheets" className="text-sm text-gray-500 hover:text-gray-700">
            &larr; 학습지 목록
          </Link>
          <span className="font-semibold text-gray-800 mr-auto">{ws.title}</span>
          <button
            onClick={() => window.print()}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-gray-800 text-white hover:bg-gray-900"
          >
            인쇄 / PDF로 저장
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500">인쇄할 것</span>
          <button onClick={() => setSheetOnly(false)} className={btn(!sheetOnly)} data-testid="sheet-worksheet" disabled={printable.length === 0}>
            학습지
          </button>
          <button onClick={() => setSheetOnly(true)} className={btn(sheetOnly)} data-testid="sheet-answers" title="학생이 답만 표시하는 종이(객관식 동그라미, 주관식 빈 칸)">
            답안지만
          </button>
          {sheetOnly && <span className="text-xs text-gray-500">문항이 22개 이하면 한 장에 2부가 나와요(가운데 자르는 선).</span>}
        </div>
        {!sheetOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500">모양</span>
          <button onClick={() => changeLayout("exam")} className={btn(layout === "exam")}>
            시험지형 2단
          </button>
          <button onClick={() => changeLayout(2)} className={btn(layout === 2)}>
            학습지형 2칸
          </button>
          <button onClick={() => changeLayout(4)} className={btn(layout === 4)}>
            학습지형 4칸
          </button>
          {layout === "exam" && (
            <>
              <span className="text-xs text-gray-500 ml-3">문제 사이 풀이 공간</span>
              {(["narrow", "normal", "wide"] as Spacing[]).map((s) => (
                <button key={s} onClick={() => changeSpacing(s)} className={btn(spacing === s)}>
                  {SPACING_LABEL[s]}
                </button>
              ))}
            </>
          )}
        </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500">디자인</span>
          {DESIGNS.map((d) => (
            <button key={d.id} onClick={() => changeDesign(d.id)} className={btn(design === d.id)} title={d.desc} data-testid={`design-${d.id}`}>
              {d.name}
            </button>
          ))}
          <span className="text-xs text-gray-500 ml-3">색</span>
          {COLORS.map((c) => (
            <button
              key={c.id}
              onClick={() => changeColor(c.id)}
              aria-label={c.name}
              aria-pressed={color === c.id}
              title={c.name}
              data-testid={`color-${c.id}`}
              className={`w-7 h-7 rounded-full grid place-items-center border-2 ${color === c.id ? "border-gray-900" : "border-transparent"}`}
            >
              <span className="w-5 h-5 rounded-full block" style={{ background: c.c }} />
            </button>
          ))}
          <span className="text-xs text-gray-500">{colorOf(color).name}</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-1.5">
            학원 이름
            <input
              value={academy}
              onChange={(e) => changeAcademy(e.target.value)}
              className="border border-gray-300 rounded-lg px-2 py-1 text-sm w-40"
              aria-label="머리말 학원 이름"
            />
          </label>
          {!sheetOnly && (
          <>
          <span className="flex items-center gap-1" role="group" aria-label="학생용 선생님용">
            {/* 학생용 = 문제만(정답·해설 없음), 선생님용 = 문제 → 빠른답지 → 해설지 */}
            <button
              onClick={() => {
                setWithAnswers(false);
                setWithSolutions(false);
              }}
              className={btn(!withAnswers && !withSolutions)}
              data-testid="edition-student"
            >
              학생용
            </button>
            <button
              onClick={() => {
                setWithAnswers(true);
                setWithSolutions(true);
              }}
              className={btn(withAnswers && withSolutions)}
              data-testid="edition-teacher"
            >
              선생님용
            </button>
          </span>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={withAnswers} onChange={(e) => setWithAnswers(e.target.checked)} />
            빠른답지
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={withSolutions} onChange={(e) => setWithSolutions(e.target.checked)} />
            해설지
          </label>
          <label className="flex items-center gap-1.5" title="종이 앞뒤로 찍어 책처럼 묶을 때: 짝수 쪽은 쪽 번호와 견출지를 왼쪽 끝에 둡니다">
            <input type="checkbox" checked={mirror} onChange={(e) => changeMirror(e.target.checked)} data-testid="mirror" />
            양면 인쇄(쪽 번호 바깥쪽)
          </label>
          </>
          )}
          <span className="text-xs text-gray-500">
            {printable.length}문제 · 총 {totalPoints}점 · 문제 {problemPages}쪽
          </span>
        </div>
      </div>

      {!sheetOnly && tooTall.length > 0 && (
        <p className="print:hidden mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {tooTall.map((n) => `${n}번`).join(", ")} 문제가 {layout === "exam" ? "한 단" : "칸"}보다 길어 잘릴 수 있어요.
          {layout === "exam"
            ? " 풀이 공간을 좁게 하거나 문제 내용을 줄여 주세요."
            : layout === 4
              ? " 2칸으로 바꾸면 칸이 두 배가 돼요."
              : " 시험지형 2단으로 바꾸거나 문제 내용을 줄여 주세요."}
        </p>
      )}

      {/* 시험지형 높이 재기용(화면 밖, 인쇄 안 됨) */}
      {layout === "exam" && (
        <div aria-hidden className="print:hidden" style={{ position: "absolute", left: -10000, top: 0, visibility: "hidden" }}>
          <div ref={mmRef} style={{ height: "100mm", width: 1 }} />
          {/* 높이 재는 칸도 같은 디자인(.pd-X) 안에 둬야 번호·상자 높이까지 맞게 잰다 */}
          <div ref={measureRef} className={`pd pd-${design}`} style={{ ...colorVars(color), width: `${COL_W_MM}mm` }}>
            {printable.map((it) => (
              <div key={it.number} data-measure style={{ display: "flow-root" }}>
                <ProblemBody it={it} design={design} showPoints={showPoints} figureMaxH="70mm" onImageLoad={remeasure} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div ref={sheetRef} className="flex flex-col items-center gap-6 print:gap-0">
        {sheetOnly ? (
          <AnswerSheetPages
            title={ws.title}
            academy={academy}
            items={data.items.map((it) => ({ number: it.number, choicesCount: it.choicesCount }))}
            paperClass={paper}
            paperStyle={paperStyle}
          />
        ) : (
        <>
        {/* 시험지형 2단 */}
        {layout === "exam" &&
          pack?.pages.map((pg, pi) => (
            <section key={pi} className={paper} style={{ ...paperStyle, height: `${PAGE_H_MM}mm`, overflow: "hidden" }}>
              {pageHeader(pi)}
              <div
                className="grid"
                style={{
                  gridTemplateColumns: "1fr 1fr",
                  columnGap: `${COL_GAP_MM}mm`,
                  height: `${bodyH(pi)}mm`,
                  backgroundImage: "linear-gradient(#d1d5db, #d1d5db)",
                  backgroundSize: "1px 100%",
                  backgroundPosition: "center",
                  backgroundRepeat: "no-repeat",
                }}
              >
                {[0, 1].map((ci) => (
                  <div key={ci} className="min-w-0">
                    {(pg.columns[ci] ?? []).map((idx, k) => (
                      <div key={idx} style={{ marginTop: k === 0 ? 0 : `${SPACING_MM[spacing]}mm`, display: "flow-root" }}>
                        <ProblemBody it={printable[idx]} design={design} showPoints={showPoints} figureMaxH="70mm" />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <Thumb design={design} unit={unit} left={isLeftPage(pi + 1, mirror)} />
              <Footer academy={academy} title={ws.title} page={pi + 1} mirror={mirror} />
            </section>
          ))}

        {/* 학습지형 2칸·4칸 */}
        {layout !== "exam" &&
          gridPages.map((items, pi) => (
            <section key={pi} className={paper} style={{ ...paperStyle, height: `${PAGE_H_MM}mm`, overflow: "hidden" }}>
              {pageHeader(pi)}
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gridTemplateRows: layout === 4 ? "1fr 1fr" : "1fr", height: `${bodyH(pi)}mm` }}>
                {items.map((it, ci) => {
                  const over = overflow.includes(it.number);
                  return (
                    <div
                      key={it.number}
                      data-cell={it.number}
                      data-over={over}
                      className={`ws-cell overflow-hidden ${ci % 2 === 0 ? "border-r border-gray-200 pr-[4mm]" : "pl-[4mm]"} ${
                        over ? "outline outline-2 outline-red-500 -outline-offset-2" : ""
                      }`}
                      style={{ height: `${cellH(pi)}mm` }}
                    >
                      <div data-body>
                        <ProblemBody it={it} design={design} showPoints={showPoints} figureMaxH={`${cellH(pi) * 0.45}mm`} onImageLoad={measureGrid} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <Thumb design={design} unit={unit} left={isLeftPage(pi + 1, mirror)} />
              <Footer academy={academy} title={ws.title} page={pi + 1} mirror={mirror} />
            </section>
          ))}

        {/* 빠른답지: 번호별 정답만 한눈에 */}
        {withAnswers && (
          <section className={paper} style={{ ...paperStyle, minHeight: `${PAGE_H_MM}mm` }}>
            <div style={{ marginBottom: "6mm" }}>
              <FirstHeader design={design} unit={unit} title={`${ws.title} · 빠른 정답`} academy={academy} totalPoints={totalPoints} fields={false} heightMm={design === "J" ? 34 : 19} />
            </div>
            <AnswerGrid design={design} items={sheetItems} />
          </section>
        )}

        {/* 해설지: 문제마다 정답과 풀이. 두 단으로 흐르고, 넘치면 다음 쪽으로 이어진다 */}
        {withSolutions && (
          <section className={paper} style={{ ...paperStyle, minHeight: `${PAGE_H_MM}mm` }}>
            <div style={{ marginBottom: "6mm" }}>
              <FirstHeader design={design} unit={unit} title={`${ws.title} · 정답과 해설`} academy={academy} totalPoints={totalPoints} fields={false} heightMm={design === "J" ? 34 : 19} />
            </div>
            <SolutionList design={design} items={sheetItems} />
          </section>
        )}
        </>
        )}
      </div>
    </div>
  );
}
