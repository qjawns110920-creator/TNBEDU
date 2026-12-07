"use client";

// 학습지 인쇄 화면. 두 가지 모양:
// - 시험지형 2단: 문제가 왼쪽 단 → 오른쪽 단 → 다음 쪽으로 이어진다. 문제 높이를 재서 단·쪽 경계에서 잘리지 않게 배치.
// - 학습지형: 한 쪽을 2칸·4칸으로 나눠 문제마다 풀이 공간을 준다.
// 쪽 크기는 mm로 고정해, 어느 컴퓨터에서 "인쇄 / PDF로 저장"해도 같은 모양이 나온다.
import { use, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import MathText from "@/components/MathText";
import { stripFigurePlaceholder } from "@/lib/math-worksheet";
import { packColumns, type PackResult } from "@/lib/print-layout";

interface PrintItem {
  number: number;
  answer: string;
  points: number;
  problemLatex: string | null;
  figureImageId: string | null;
  solution: string | null;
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
const DEFAULT_ACADEMY = "T&BEDU 수학";

// A4 세로(210×297mm), 여백 12mm → 쓰는 면 186×273mm
const PAGE_W_MM = 186;
const PAGE_H_MM = 297 - 24;
// 학습지형 쪽 머리
const HEADER_MM = 14;
const GRID_H_MM = PAGE_H_MM - HEADER_MM;
// 시험지형: 단 사이 8mm, 첫 쪽 머리말 30mm, 다음 쪽 머리 12mm
const COL_GAP_MM = 8;
const COL_W_MM = (PAGE_W_MM - COL_GAP_MM) / 2;
const EXAM_FIRST_HEADER_MM = 30;
const EXAM_HEADER_MM = 12;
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

// 문제 한 개(두 모양 공용)
function ProblemBody({
  it,
  showPoints,
  figureMaxH,
  onImageLoad,
}: {
  it: PrintItem;
  showPoints: boolean;
  figureMaxH: string;
  onImageLoad?: () => void;
}) {
  return (
    <div className="text-[10.5pt] leading-relaxed">
      <div className="flex gap-1.5">
        <span className="font-bold">{it.number}.</span>
        <div className="flex-1 min-w-0">
          <MathText text={it.figureImageId ? stripFigurePlaceholder(it.problemLatex!) : it.problemLatex!} />
          {showPoints && <span className="ml-1 text-[9pt] text-gray-700">[{it.points}점]</span>}
        </div>
      </div>
      {it.figureImageId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/math-images/${it.figureImageId}`}
          alt={`${it.number}번 그림`}
          onLoad={onImageLoad}
          className="mt-2 mx-auto block"
          style={{ maxWidth: "100%", maxHeight: figureMaxH }}
        />
      )}
    </div>
  );
}

export default function WorksheetPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<PrintData | null>(null);
  const [error, setError] = useState("");
  const [layout, setLayout] = useState<Layout>("exam");
  const [spacing, setSpacing] = useState<Spacing>("normal");
  const [academy, setAcademy] = useState(DEFAULT_ACADEMY);
  const [withAnswers, setWithAnswers] = useState(true);
  const [withSolutions, setWithSolutions] = useState(true); // 기본: 문제 → 빠른답지 → 해설지를 한 PDF로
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
    const res = packColumns(heights, PAGE_H_MM - EXAM_HEADER_MM, gap, PAGE_H_MM - EXAM_FIRST_HEADER_MM);
    setPack(res);
  }, [layout, data, spacing, measureTick, showPoints]);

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
  }, [data, layout, measureGrid]);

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

  if (printable.length === 0) {
    return (
      <div className="text-center py-12 space-y-3">
        <p className="text-gray-600">이 학습지는 외부 문제지로 등록해서 여기서 인쇄할 수 없어요. 문제은행으로 만든 학습지만 인쇄돼요.</p>
        <Link href="/worksheets" className="text-sm text-blue-600 hover:underline">
          학습지 목록으로
        </Link>
      </div>
    );
  }

  const ws = data.worksheet;
  const gridPages = layout === "exam" ? [] : chunk(printable, layout);
  const cellH = layout === 4 ? GRID_H_MM / 2 : GRID_H_MM;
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
        @page { size: A4; margin: 12mm; }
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
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={withAnswers} onChange={(e) => setWithAnswers(e.target.checked)} />
            빠른답지
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={withSolutions} onChange={(e) => setWithSolutions(e.target.checked)} />
            해설지
          </label>
          <span className="text-xs text-gray-500">
            {printable.length}문제 · 총 {totalPoints}점 · 문제 {problemPages}쪽
          </span>
        </div>
      </div>

      {tooTall.length > 0 && (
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
          <div ref={measureRef} style={{ width: `${COL_W_MM}mm` }}>
            {printable.map((it) => (
              <div key={it.number} data-measure style={{ display: "flow-root" }}>
                <ProblemBody it={it} showPoints={showPoints} figureMaxH="70mm" onImageLoad={remeasure} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div ref={sheetRef} className="flex flex-col items-center gap-6 print:gap-0">
        {/* 시험지형 2단 */}
        {layout === "exam" &&
          pack?.pages.map((pg, pi) => (
            <section
              key={pi}
              className="ws-page bg-white shadow-md"
              style={{ width: `${PAGE_W_MM}mm`, height: `${PAGE_H_MM}mm`, boxSizing: "content-box", overflow: "hidden" }}
            >
              {pi === 0 ? (
                <header style={{ height: `${EXAM_FIRST_HEADER_MM - 4}mm`, marginBottom: "4mm" }} className="border-b-2 border-gray-900 flex flex-col justify-end">
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-xs text-gray-600">{academy}</div>
                      <div className="text-lg font-bold leading-tight">
                        {ws.title}
                        {ws.grade && <span className="ml-2 text-sm font-normal text-gray-600">{ws.grade}</span>}
                      </div>
                    </div>
                    <table className="text-xs border border-gray-700 mb-1">
                      <tbody>
                        <tr>
                          <td className="border border-gray-700 px-2 py-1 bg-gray-50">이름</td>
                          <td className="border border-gray-700 px-2 py-1 w-24" />
                          <td className="border border-gray-700 px-2 py-1 bg-gray-50">점수</td>
                          <td className="border border-gray-700 px-2 py-1 w-16 text-right text-gray-500">/ {totalPoints}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </header>
              ) : (
                <header
                  style={{ height: `${EXAM_HEADER_MM - 3}mm`, marginBottom: "3mm" }}
                  className="border-b border-gray-700 flex items-end justify-between text-xs text-gray-700"
                >
                  <span>
                    {academy} · {ws.title}
                  </span>
                  <span>
                    {pi + 1} / {totalPages}
                  </span>
                </header>
              )}
              <div
                className="grid"
                style={{
                  gridTemplateColumns: "1fr 1fr",
                  columnGap: `${COL_GAP_MM}mm`,
                  height: `${PAGE_H_MM - (pi === 0 ? EXAM_FIRST_HEADER_MM : EXAM_HEADER_MM)}mm`,
                  backgroundImage: "linear-gradient(#9ca3af, #9ca3af)",
                  backgroundSize: "1px 100%",
                  backgroundPosition: "center",
                  backgroundRepeat: "no-repeat",
                }}
              >
                {[0, 1].map((ci) => (
                  <div key={ci} className="min-w-0">
                    {(pg.columns[ci] ?? []).map((idx, k) => (
                      <div key={idx} style={{ marginTop: k === 0 ? 0 : `${SPACING_MM[spacing]}mm`, display: "flow-root" }}>
                        <ProblemBody it={printable[idx]} showPoints={showPoints} figureMaxH="70mm" />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          ))}

        {/* 학습지형 2칸·4칸 */}
        {layout !== "exam" &&
          gridPages.map((items, pi) => (
            <section
              key={pi}
              className="ws-page bg-white shadow-md"
              style={{ width: `${PAGE_W_MM}mm`, height: `${PAGE_H_MM}mm`, padding: 0, boxSizing: "content-box" }}
            >
              <header className="flex items-end justify-between border-b-2 border-gray-900" style={{ height: `${HEADER_MM - 3}mm`, marginBottom: "3mm" }}>
                <div className="text-base font-bold">
                  <span className="text-xs font-normal text-gray-600 mr-2">{academy}</span>
                  {ws.title}
                  {ws.grade && <span className="ml-2 text-sm font-normal text-gray-600">{ws.grade}</span>}
                </div>
                <div className="text-xs text-gray-700 flex gap-4">
                  <span>이름 ____________</span>
                  <span>
                    {pi + 1} / {totalPages}
                  </span>
                </div>
              </header>
              <div
                className="grid"
                style={{ gridTemplateColumns: "1fr 1fr", gridTemplateRows: layout === 4 ? "1fr 1fr" : "1fr", height: `${GRID_H_MM}mm` }}
              >
                {items.map((it, ci) => {
                  const over = overflow.includes(it.number);
                  return (
                    <div
                      key={it.number}
                      data-cell={it.number}
                      data-over={over}
                      className={`ws-cell overflow-hidden ${ci % 2 === 0 ? "border-r border-gray-400 pr-[4mm]" : "pl-[4mm]"} ${
                        layout === 4 && ci < 2 ? "border-b border-gray-300" : ""
                      } ${over ? "outline outline-2 outline-red-500 -outline-offset-2" : ""}`}
                      style={{ height: `${cellH}mm`, paddingTop: "2mm" }}
                    >
                      <div data-body>
                        <ProblemBody it={it} showPoints={showPoints} figureMaxH={`${cellH * 0.45}mm`} onImageLoad={measureGrid} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

        {/* 빠른답지: 번호별 정답만 한눈에 */}
        {withAnswers && (
          <section className="ws-page bg-white shadow-md" style={{ width: `${PAGE_W_MM}mm`, minHeight: `${PAGE_H_MM}mm` }}>
            <header className="border-b-2 border-gray-900 pb-2 mb-4 text-base font-bold">
              {ws.title} · 빠른답지
            </header>
            <div className="grid grid-cols-5 gap-2 text-sm">
              {printable.map((it) => (
                <div key={it.number} className="border border-gray-300 rounded px-2 py-1 flex gap-2">
                  <span className="font-bold">{it.number}</span>
                  <MathText text={it.answer} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 해설지: 문제마다 정답과 풀이. 풀이가 쪽을 넘으면 자연스럽게 다음 쪽으로 이어진다 */}
        {withSolutions && (
          <section className="ws-page bg-white shadow-md" style={{ width: `${PAGE_W_MM}mm`, minHeight: `${PAGE_H_MM}mm` }}>
            <header className="border-b-2 border-gray-900 pb-2 mb-4 text-base font-bold">
              {ws.title} · 해설
            </header>
            <div className="space-y-4 text-[10pt] leading-relaxed">
              {printable.map((it) => (
                <div key={it.number} className="sol-item border-b border-gray-200 pb-3">
                  <div className="font-bold mb-1">
                    {it.number}번 · 정답 <MathText text={it.answer} />
                  </div>
                  {it.solution ? (
                    <div className="whitespace-pre-wrap">
                      <MathText text={it.solution} />
                    </div>
                  ) : (
                    <div className="text-gray-400">(해설 없음 — 정답·해설 PDF를 같은 출처로 올리거나 문제은행에서 문제를 고쳐 넣을 수 있어요)</div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
