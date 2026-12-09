"use client";

// 책 인쇄 화면(학생용·선생님용). 쪽 배치 규칙은 lib/book-plan.ts planBook:
// 표지(1쪽, 오른쪽) → 목차(2쪽) → 단원마다 [개념 쪽(오른쪽 시작) → Practice 간지(오른쪽) → 문제(왼쪽 시작)].
// 자리가 안 맞으면 NOTE(필기) 쪽이 끼어든다. 문항 번호는 책 전체로 이어지고, 선생님용만 맨 뒤에 정답과 해설.
// 양면 인쇄가 기준이라 쪽 번호·견출지는 늘 바깥쪽(짝수 쪽 = 왼쪽 끝).
import { Fragment, use, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import MathText from "@/components/MathText";
import ProblemBody from "@/components/print/ProblemBody";
import { packColumns } from "@/lib/print-layout";
import { COLORS, DEFAULT_COLOR, DEFAULT_DESIGN, DESIGNS, colorOf, colorVars, isDesign, sheetUnit, type DesignId, type SheetUnit } from "@/lib/print-design";
import { DESIGN_CSS } from "@/components/print/design-css";
import { AnswerGrid, FirstHeader, Footer, isLeftPage, SolutionList, TBMark, Thumb } from "@/components/print/WorksheetDesign";
import { conceptLines, numberStarts, planBook, type BookPage, type ConceptLine } from "@/lib/book-plan";

interface PrintItem {
  number: number;
  answer: string;
  points: number;
  problemLatex: string | null;
  figureImageId: string | null;
  solution: string | null;
  typeName: string | null;
  courseName: string | null;
  unitNo: number | null;
  unitName: string | null;
}
interface ThemeData {
  title: string;
  concept: string;
  conceptPages: number;
  items: PrintItem[]; // 책 번호로 바꾼 문항(문제 글이 있는 것만)
  unit: SheetUnit;
  missing: string | null; // 학습지를 못 불러온 까닭
}
interface BookData {
  title: string;
  tagline: string;
  themes: ThemeData[];
}

type Spacing = "narrow" | "normal" | "wide";
type Edition = "student" | "teacher";

// 학습지 인쇄와 같은 설정을 같이 쓴다(디자인·색·학원 이름·풀이 공간)
const ACADEMY_KEY = "worksheet-print-academy";
const SPACING_KEY = "worksheet-print-spacing";
const DESIGN_KEY = "worksheet-print-design";
const COLOR_KEY = "worksheet-print-color";
const DEFAULT_ACADEMY = "T&BEDU 수학";

// A4: 위아래 여백 12mm는 프린터(@page), 좌우 12mm는 종이 안쪽 → 쓰는 면 186×273mm(학습지 인쇄와 같음)
const PAPER_W_MM = 210;
const SIDE_MM = 12;
const PAGE_W_MM = PAPER_W_MM - SIDE_MM * 2;
const PAGE_H_MM = 297 - 24;
const FOOTER_MM = 8;
const RUN_HEAD_MM = 13; // 문제 쪽 머리(단원 이름 줄) + 아래 여백
const CONCEPT_HEAD_MM = 26; // 개념 쪽 머리
const COL_GAP_MM = 8;
const COL_W_MM = (PAGE_W_MM - COL_GAP_MM) / 2;
const SPACING_MM: Record<Spacing, number> = { narrow: 8, normal: 25, wide: 50 };
const SPACING_LABEL: Record<Spacing, string> = { narrow: "좁게", normal: "보통", wide: "넓게" };
const PROBLEM_BODY_MM = PAGE_H_MM - RUN_HEAD_MM - FOOTER_MM;
const CONCEPT_BODY_MM = PAGE_H_MM - CONCEPT_HEAD_MM - FOOTER_MM;

const BOOK_CSS = `
.pd .bk-cover{height:100%;display:flex;flex-direction:column;justify-content:space-between;padding:30mm 6mm 14mm}
.pd .bk-band{height:3mm;width:40mm;background:var(--ac);border-radius:99px}
.pd .bk-cover h1{font-size:34pt;font-weight:900;letter-spacing:-.03em;line-height:1.15;margin-top:10mm;word-break:keep-all}
.pd .bk-cover p{font-size:13pt;color:#555;margin-top:5mm;word-break:keep-all}
.pd .bk-ed{display:inline-block;margin-top:12mm;border:.5mm solid var(--ac);color:var(--act);font-weight:900;font-size:12pt;border-radius:1.5mm;padding:1mm 4mm}
.pd .bk-name{display:flex;gap:4mm;align-items:flex-end;font-size:11pt;color:#555}
.pd .bk-name i{display:inline-block;width:55mm;border-bottom:.3mm solid #999;height:6mm}
.pd .bk-sect{display:flex;align-items:flex-end;gap:4mm;border-bottom:.6mm solid var(--ac);padding-bottom:2mm}
.pd .bk-sect b{font-size:22pt;font-weight:900;letter-spacing:-.02em;line-height:1}
.pd .bk-sect small{font-size:9pt;color:var(--act);font-weight:700;letter-spacing:.14em}
.pd .bk-toc{margin-top:8mm;font-size:11pt}
.pd .bk-toc li{display:grid;grid-template-columns:16mm 1fr auto;gap:3mm;align-items:baseline;padding:3mm 0;border-bottom:.25mm dashed #ccc}
.pd .bk-toc .no{font-weight:900;color:var(--act)}
.pd .bk-toc .t{font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd .bk-toc .sub{display:block;font-size:8.5pt;color:#888;font-weight:400;margin-top:.5mm}
.pd .bk-toc .pg{font-weight:900;min-width:10mm;text-align:right}
.pd .bk-chead{height:${CONCEPT_HEAD_MM - 4}mm;margin-bottom:4mm;display:flex;flex-direction:column;justify-content:flex-end}
.pd .bk-ctag{font-size:8.5pt;font-weight:900;letter-spacing:.16em;color:var(--act)}
.pd .bk-ctitle{font-size:16pt;font-weight:900;letter-spacing:-.02em;border-bottom:.6mm solid var(--ac);padding-bottom:1.5mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd .bk-cl{font-size:10.5pt;line-height:1.75}
.pd .bk-cl.h1{font-size:13pt;font-weight:900;margin-top:2mm;color:var(--act)}
.pd .bk-cl.h2{font-size:11pt;font-weight:900;margin-top:1mm;padding-left:2.5mm;border-left:1mm solid var(--ac)}
.pd .bk-cl.li{display:flex;gap:2mm;padding-left:2mm}
.pd .bk-cl.li>span:first-child{color:var(--act);font-weight:900;flex:none}
.pd .bk-cl.gap{height:3mm}
.pd .bk-lines{background-image:linear-gradient(to bottom,transparent calc(100% - .25mm),#dcdcdc calc(100% - .25mm));background-size:100% 9mm}
.pd .bk-prac{height:100%;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:0 8mm}
.pd .bk-prac .u{font-size:11pt;font-weight:900;letter-spacing:.18em;color:var(--act)}
.pd .bk-prac h2{font-size:40pt;font-weight:900;letter-spacing:-.03em;line-height:1;margin-top:3mm}
.pd .bk-prac h3{font-size:18pt;font-weight:700;margin-top:6mm;word-break:keep-all}
.pd .bk-prac .r{font-size:10pt;color:#777;margin-top:2mm}
.pd .bk-rec{margin-top:16mm;display:flex;gap:10mm;font-size:12pt;align-items:flex-end;border:.4mm solid var(--ac);border-radius:2mm;padding:5mm 7mm;background:var(--tint2)}
.pd .bk-rec span{display:flex;align-items:flex-end;gap:2mm;white-space:nowrap}
.pd .bk-rec i{display:inline-block;width:30mm;border-bottom:.3mm solid #888;height:6mm}
.pd .bk-rec i.s{width:14mm}
.pd .bk-note{font-size:13pt;font-weight:900;letter-spacing:.2em;color:var(--act);border-bottom:.6mm solid var(--ac);padding-bottom:1.5mm;margin-bottom:4mm}
.pd .bk-run{height:${RUN_HEAD_MM - 4}mm;margin-bottom:4mm;border-bottom:.4mm solid var(--ac);display:flex;align-items:flex-end;justify-content:space-between;padding-bottom:1mm;font-size:8.5pt;color:#555;gap:3mm}
.pd .bk-run b{color:var(--act);font-weight:900;margin-right:2mm}
`;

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

const two = (n: number) => String(n + 1).padStart(2, "0");

function ConceptLineView({ line }: { line: ConceptLine }) {
  if (line.kind === "gap") return <div className="bk-cl gap" />;
  if (line.kind === "li")
    return (
      <div className="bk-cl li">
        <span>{line.marker}</span>
        <span className="min-w-0">
          <MathText text={line.text} />
        </span>
      </div>
    );
  return (
    <div className={`bk-cl ${line.kind}`}>
      <MathText text={line.text} />
    </div>
  );
}

// 줄 높이 목록 → 쪽마다 들어갈 줄 번호(위에서부터 채움)
function fillPages(heights: number[], pageH: number): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  let used = 0;
  heights.forEach((h, i) => {
    if (cur.length > 0 && used + h > pageH) {
      out.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(i);
    used += h;
  });
  if (cur.length) out.push(cur);
  return out;
}

export default function BookPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edition?: string }>;
}) {
  const { id } = use(params);
  const sp = use(searchParams);
  const [edition, setEdition] = useState<Edition>(sp.edition === "teacher" ? "teacher" : "student");
  const [data, setData] = useState<BookData | null>(null);
  const [error, setError] = useState("");
  const [spacing, setSpacing] = useState<Spacing>("normal");
  const [academy, setAcademy] = useState(DEFAULT_ACADEMY);
  const [design, setDesign] = useState<DesignId>(DEFAULT_DESIGN);
  const [color, setColor] = useState(DEFAULT_COLOR);

  const measureRef = useRef<HTMLDivElement>(null);
  const mmRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ problemPages: number[][][][]; conceptPages: number[][][]; tooTall: number[]; longConcept: string[] } | null>(null);
  const [measureTick, setMeasureTick] = useState(0);
  const remeasure = useCallback(() => setMeasureTick((n) => n + 1), []);

  useEffect(() => {
    (async () => {
      const r = await fetch(`/api/books/${id}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "책을 불러오지 못했어요.");
      const themes = d.themes as { worksheetId: string; title: string; concept: string; conceptPages: number; worksheet: { title: string } | null }[];
      // 단원마다 학습지 문제를 한꺼번에(나란히) 받는다
      const sheets = await Promise.all(
        themes.map(async (t) => {
          const res = await fetch(`/api/worksheets/${t.worksheetId}/print`);
          const j = await res.json().catch(() => ({}));
          return res.ok ? (j as { worksheet: { title: string; grade: string | null }; items: PrintItem[] }) : null;
        }),
      );
      const raw = sheets.map((s) => (s?.items ?? []).filter((it) => it.problemLatex));
      const starts = numberStarts(raw.map((r) => r.length));
      const out: ThemeData[] = themes.map((t, i) => {
        const s = sheets[i];
        const items = raw[i].map((it, k) => ({ ...it, number: starts[i] + k }));
        return {
          title: t.title || s?.worksheet.title || t.worksheet?.title || `단원 ${i + 1}`,
          concept: t.concept,
          conceptPages: t.conceptPages,
          items,
          unit: sheetUnit(items, s?.worksheet.grade ?? null),
          missing: !s ? "학습지를 불러오지 못했어요(지워졌을 수 있어요)" : items.length === 0 ? "인쇄할 문제가 없어요(외부 문제지는 넣을 수 없어요)" : null,
        };
      });
      const a = readSetting(ACADEMY_KEY);
      if (a !== null) setAcademy(a);
      const spc = readSetting(SPACING_KEY);
      if (spc === "narrow" || spc === "normal" || spc === "wide") setSpacing(spc);
      const dz = readSetting(DESIGN_KEY);
      if (isDesign(dz)) setDesign(dz);
      const c = readSetting(COLOR_KEY);
      if (c) setColor(colorOf(c).id);
      setData({ title: d.book.title, tagline: d.book.tagline ?? "", themes: out });
    })().catch((e) => setError(e instanceof Error ? e.message : "오류"));
  }, [id]);

  const allItems = data?.themes.flatMap((t) => t.items) ?? [];
  const showPoints = new Set(allItems.map((it) => it.points)).size > 1;

  // 글꼴(수식 포함)을 다 받은 뒤 한 번 더 잰다
  useEffect(() => {
    if (!data) return;
    let alive = true;
    document.fonts?.ready.then(() => alive && remeasure());
    return () => {
      alive = false;
    };
  }, [data, remeasure]);

  // 숨긴 칸에서 문제·개념 줄 높이를 재서 단원마다 쪽을 나눈다
  useLayoutEffect(() => {
    if (!data) return;
    const box = measureRef.current;
    const mm = mmRef.current?.getBoundingClientRect().height;
    if (!box || !mm) return;
    const pxPerMm = mm / 100;
    const h = (el: HTMLElement) => el.getBoundingClientRect().height / pxPerMm;
    const gap = SPACING_MM[spacing];
    const tooTall: number[] = [];
    const longConcept: string[] = [];
    const problemPages = data.themes.map((t, ti) => {
      const heights = [...box.querySelectorAll<HTMLElement>(`[data-q="${ti}"]`)].map(h);
      const res = packColumns(heights, PROBLEM_BODY_MM, gap, PROBLEM_BODY_MM);
      res.tooTall.forEach((i) => tooTall.push(t.items[i].number));
      return res.pages.map((p) => p.columns);
    });
    const conceptPages = data.themes.map((t, ti) => {
      const heights = [...box.querySelectorAll<HTMLElement>(`[data-c="${ti}"]`)].map(h);
      const pages = fillPages(heights, CONCEPT_BODY_MM);
      if (pages.length > t.conceptPages) longConcept.push(t.title);
      return pages;
    });
    setLayout({ problemPages, conceptPages, tooTall, longConcept });
  }, [data, spacing, measureTick, showPoints, design]);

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

  const back = (
    <Link href={`/books/${id}`} className="text-sm text-blue-600 hover:underline">
      책 고치기로
    </Link>
  );
  if (error)
    return (
      <div className="text-center py-12 space-y-3">
        <p className="text-gray-600">{error}</p>
        {back}
      </div>
    );
  if (!data) return <div className="text-center text-gray-400 py-12">책을 불러오는 중...</div>;
  if (data.themes.length === 0)
    return (
      <div className="text-center py-12 space-y-3">
        <p className="text-gray-600">아직 단원이 없어요. 책 고치기에서 학습지를 단원으로 더해 주세요.</p>
        {back}
      </div>
    );

  const teacher = edition === "teacher";
  // 개념 쪽 수 = 원장님이 고른 쪽 수와 글에 필요한 쪽 수 중 큰 쪽(글이 잘리지 않게)
  const conceptCount = (ti: number) => Math.max(data.themes[ti].conceptPages, layout?.conceptPages[ti]?.length ?? 0);
  const plan = layout
    ? planBook(
        data.themes.map((_, ti) => ({ conceptPages: conceptCount(ti), problemPages: layout.problemPages[ti].length })),
        data.themes.map((t) => t.items.length),
      )
    : null;
  const lines = data.themes.map((t) => conceptLines(t.concept));
  const paper = `ws-page pd pd-${design} bg-white shadow-md`;
  const paperStyle = { ...colorVars(color), width: `${PAPER_W_MM}mm`, padding: `0 ${SIDE_MM}mm`, boxSizing: "border-box" } as React.CSSProperties;
  const fixed = { ...paperStyle, height: `${PAGE_H_MM}mm`, overflow: "hidden" } as React.CSSProperties;
  const bookUnit: SheetUnit = { badge: "책", crumb: data.title, thumb: "정답" };
  const sheetItems = allItems.map((it) => ({ number: it.number, answer: it.answer, solution: it.solution, typeName: it.typeName }));
  const missing = data.themes.filter((t) => t.missing);

  function renderPage(p: BookPage) {
    const foot = <Footer academy={academy} title={data!.title} page={p.page} mirror />;
    const common = { className: paper, style: fixed, "data-kind": p.kind, "data-page": p.page };
    if (p.kind === "cover")
      return (
        <section {...common}>
          <div className="bk-cover">
            <div>
              <div className="bk-band" />
              <h1>{data!.title}</h1>
              {data!.tagline && <p>{data!.tagline}</p>}
              <span className="bk-ed" data-testid="cover-edition">
                {teacher ? "선생님용 · 정답과 해설 포함" : "학생용"}
              </span>
            </div>
            <div className="flex items-end justify-between">
              <span className="bk-name">
                이름 <i />
              </span>
              <span className="pd-logo">
                <TBMark size="13mm" />
                <span>
                  <b style={{ fontSize: "12pt" }}>{academy}</b>
                  <small>MATH ACADEMY</small>
                </span>
              </span>
            </div>
          </div>
        </section>
      );
    if (p.kind === "toc")
      return (
        <section {...common}>
          <div style={{ paddingTop: "10mm" }}>
            <div className="bk-sect">
              <b>차례</b>
              <small>CONTENTS</small>
            </div>
            <ol className="bk-toc">
              {plan!.toc.map((e) => {
                const t = data!.themes[e.theme];
                return (
                  <li key={e.theme}>
                    <span className="no">{two(e.theme)}</span>
                    <span className="t">
                      {t.title}
                      <span className="sub">
                        개념 {e.conceptPage}쪽 · 문제 {e.problemPage}쪽
                        {t.items.length > 0 && ` · ${e.firstNumber}~${e.lastNumber}번`}
                      </span>
                    </span>
                    <span className="pg">{e.conceptPage}</span>
                  </li>
                );
              })}
              {teacher && (
                <li>
                  <span className="no">·</span>
                  <span className="t">정답과 해설</span>
                  <span className="pg">뒤</span>
                </li>
              )}
            </ol>
          </div>
          {foot}
        </section>
      );
    if (p.kind === "concept") {
      const t = data!.themes[p.theme];
      const idx = layout!.conceptPages[p.theme][p.part] ?? [];
      return (
        <section {...common}>
          <div className="bk-chead">
            <span className="bk-ctag">UNIT {two(p.theme)} · KEY PRINCIPLE · 핵심 개념</span>
            <div className="bk-ctitle">{t.title}</div>
          </div>
          {idx.length > 0 ? (
            // 글 아래 남는 자리는 필기 줄
            <div style={{ height: `${CONCEPT_BODY_MM}mm`, overflow: "hidden", display: "flex", flexDirection: "column" }}>
              {idx.map((i) => (
                <ConceptLineView key={i} line={lines[p.theme][i]} />
              ))}
              <div className="bk-lines" style={{ flex: 1, marginTop: "4mm", marginBottom: "2mm" }} />
            </div>
          ) : (
            // 개념 글이 없거나 남는 쪽: 판서·필기용 줄 칸
            <div className="bk-lines" style={{ height: `${CONCEPT_BODY_MM - 2}mm` }} />
          )}
          {foot}
        </section>
      );
    }
    if (p.kind === "practice") {
      const t = data!.themes[p.theme];
      const e = plan!.toc[p.theme];
      return (
        <section {...common}>
          <div className="bk-prac">
            <span className="u">UNIT {two(p.theme)}</span>
            <h2>Practice</h2>
            <h3>{t.title}</h3>
            {t.items.length > 0 && (
              <span className="r">
                {e.firstNumber}번 ~ {e.lastNumber}번 · {t.items.length}문제
              </span>
            )}
            <div className="bk-rec" data-testid="practice-record">
              <span>
                푼 날짜 <i />
              </span>
              <span>
                맞은 개수 <i className="s" /> / {t.items.length}
              </span>
            </div>
          </div>
          {foot}
        </section>
      );
    }
    if (p.kind === "problems") {
      const t = data!.themes[p.theme];
      const cols = layout!.problemPages[p.theme][p.part] ?? [];
      const e = plan!.toc[p.theme];
      return (
        <section {...common}>
          <div className="bk-run">
            <span className="min-w-0 truncate">
              <b>UNIT {two(p.theme)}</b>
              {t.title}
            </span>
            {t.items.length > 0 && (
              <span className="flex-none">
                {e.firstNumber}~{e.lastNumber}번
              </span>
            )}
          </div>
          {t.missing ? (
            <p className="text-sm text-gray-500 pt-4">{t.missing}</p>
          ) : (
            <div
              className="grid"
              style={{
                gridTemplateColumns: "1fr 1fr",
                columnGap: `${COL_GAP_MM}mm`,
                height: `${PROBLEM_BODY_MM}mm`,
                backgroundImage: "linear-gradient(#d1d5db, #d1d5db)",
                backgroundSize: "1px 100%",
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",
              }}
            >
              {[0, 1].map((ci) => (
                <div key={ci} className="min-w-0">
                  {(cols[ci] ?? []).map((idx, k) => (
                    <div key={idx} style={{ marginTop: k === 0 ? 0 : `${SPACING_MM[spacing]}mm`, display: "flow-root" }}>
                      <ProblemBody it={t.items[idx]} design={design} showPoints={showPoints} figureMaxH="70mm" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          <Thumb design={design} unit={t.unit} left={isLeftPage(p.page, true)} />
          {foot}
        </section>
      );
    }
    // NOTE(자리 맞추기용 필기 쪽)
    return (
      <section {...common}>
        <div style={{ paddingTop: "8mm" }}>
          <div className="bk-note">NOTE</div>
          <div className="bk-lines" style={{ height: `${PAGE_H_MM - 8 - 14 - FOOTER_MM}mm` }} />
        </div>
        {foot}
      </section>
    );
  }

  const btn = (on: boolean) =>
    `px-3 py-1.5 text-sm rounded-lg border ${on ? "bg-emerald-700 text-white border-emerald-700" : "border-gray-300 hover:bg-gray-50"}`;
  const counts = plan
    ? {
        total: plan.pages.length,
        note: plan.pages.filter((p) => p.kind === "note").length,
      }
    : null;

  return (
    <div>
      <style>{`
        @page { size: A4; margin: 12mm 0; }
        .pd { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        ${DESIGN_CSS}
        ${BOOK_CSS}
        @media print {
          .ws-page { box-shadow: none !important; margin: 0 !important; break-after: page; }
          .ws-page:last-child { break-after: auto; }
        }
      `}</style>

      {/* 조작 바 (인쇄 시 숨김) */}
      <div className="print:hidden space-y-3 mb-4 bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/books/${id}`} className="text-sm text-gray-500 hover:text-gray-700">
            &larr; 책 고치기
          </Link>
          <span className="font-semibold text-gray-800 mr-auto">{data.title}</span>
          <button onClick={() => window.print()} className="px-4 py-2 text-sm font-medium rounded-lg bg-gray-800 text-white hover:bg-gray-900">
            인쇄 / PDF로 저장
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500">판</span>
          <button onClick={() => setEdition("student")} className={btn(!teacher)} data-testid="edition-student">
            학생용(정답 없음)
          </button>
          <button onClick={() => setEdition("teacher")} className={btn(teacher)} data-testid="edition-teacher">
            선생님용(정답과 해설)
          </button>
          <span className="text-xs text-gray-500 ml-3">문제 사이 풀이 공간</span>
          {(["narrow", "normal", "wide"] as Spacing[]).map((s) => (
            <button key={s} onClick={() => changeSpacing(s)} className={btn(spacing === s)}>
              {SPACING_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500">디자인</span>
          {DESIGNS.map((d) => (
            <button key={d.id} onClick={() => changeDesign(d.id)} className={btn(design === d.id)} title={d.desc}>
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
              className={`w-7 h-7 rounded-full grid place-items-center border-2 ${color === c.id ? "border-gray-900" : "border-transparent"}`}
            >
              <span className="w-5 h-5 rounded-full block" style={{ background: c.c }} />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-1.5">
            학원 이름
            <input
              value={academy}
              onChange={(e) => changeAcademy(e.target.value)}
              className="border border-gray-300 rounded-lg px-2 py-1 text-sm w-40"
              aria-label="학원 이름"
            />
          </label>
          {counts && (
            <span className="text-xs text-gray-500" data-testid="book-summary">
              단원 {data.themes.length}개 · {allItems.length}문제 · 본문 {counts.total}쪽(필기 쪽 {counts.note}개 포함)
              {teacher && " + 정답과 해설"}
            </span>
          )}
        </div>
        <p className="text-xs text-gray-500">
          양면 인쇄 기준이에요: 프린터에서 &lsquo;양면(긴 쪽 넘김)&rsquo;을 고르세요. 홀수 쪽이 오른쪽, 짝수 쪽이 왼쪽이 되도록 NOTE 쪽이 자동으로 끼어들어요.
        </p>
      </div>

      {(missing.length > 0 || (layout && (layout.tooTall.length > 0 || layout.longConcept.length > 0))) && (
        <div className="print:hidden mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 space-y-1">
          {missing.map((t) => (
            <p key={t.title}>
              ‘{t.title}’: {t.missing}
            </p>
          ))}
          {layout && layout.tooTall.length > 0 && (
            <p>{layout.tooTall.map((n) => `${n}번`).join(", ")} 문제가 한 단보다 길어 잘릴 수 있어요. 풀이 공간을 좁게 해 보세요.</p>
          )}
          {layout && layout.longConcept.length > 0 && (
            <p>
              {layout.longConcept.map((t) => `‘${t}’`).join(", ")}의 개념 글이 고른 쪽 수보다 길어서 개념 쪽을 늘렸어요.
            </p>
          )}
        </div>
      )}

      {/* 높이 재기용(화면 밖, 인쇄 안 됨) */}
      <div aria-hidden className="print:hidden" style={{ position: "absolute", left: -10000, top: 0, visibility: "hidden" }}>
        <div ref={mmRef} style={{ height: "100mm", width: 1 }} />
        <div ref={measureRef} className={`pd pd-${design}`} style={colorVars(color)}>
          <div style={{ width: `${COL_W_MM}mm` }}>
            {data.themes.map((t, ti) =>
              t.items.map((it) => (
                <div key={it.number} data-q={ti} style={{ display: "flow-root" }}>
                  <ProblemBody it={it} design={design} showPoints={showPoints} figureMaxH="70mm" onImageLoad={remeasure} />
                </div>
              )),
            )}
          </div>
          <div style={{ width: `${PAGE_W_MM}mm` }}>
            {lines.map((ls, ti) =>
              measurable(ls).map((line, li) => (
                <div key={`${ti}-${li}`} data-c={ti} style={{ display: "flow-root" }}>
                  <ConceptLineView line={line} />
                </div>
              )),
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center gap-6 print:gap-0">
        {plan ? plan.pages.map((p) => <Fragment key={p.page}>{renderPage(p)}</Fragment>) : <p className="text-gray-400 py-12">쪽을 나누는 중...</p>}

        {/* 선생님용만: 빠른 정답 → 정답과 해설(새 쪽에서 시작, 넘치면 다음 쪽으로 이어짐) */}
        {plan && teacher && (
          <>
            <section className={paper} style={{ ...paperStyle, minHeight: `${PAGE_H_MM}mm` }} data-kind="answers">
              <div style={{ marginBottom: "6mm" }}>
                <FirstHeader design={design} unit={bookUnit} title={`${data.title} · 빠른 정답`} academy={academy} totalPoints={0} fields={false} heightMm={design === "J" ? 34 : 19} />
              </div>
              <AnswerGrid design={design} items={sheetItems} />
            </section>
            <section className={paper} style={{ ...paperStyle, minHeight: `${PAGE_H_MM}mm` }} data-kind="solutions">
              <div style={{ marginBottom: "6mm" }}>
                <FirstHeader design={design} unit={bookUnit} title={`${data.title} · 정답과 해설`} academy={academy} totalPoints={0} fields={false} heightMm={design === "J" ? 34 : 19} />
              </div>
              <SolutionList design={design} items={sheetItems} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}

// 개념 글이 없으면 잴 줄도 없다(빈 글 = 판서용 빈 쪽)
function measurable(ls: ConceptLine[]): ConceptLine[] {
  return ls.every((l) => l.kind === "gap") ? [] : ls;
}
