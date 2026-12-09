// 학습지 답안지(학생이 답만 표시하는 종이). 배치 규칙은 lib/answer-sheet.ts planAnswerSheet.
// 객관식은 ①~⑤ 동그라미(칠하거나 동그라미), 주관식은 빈 칸. 한 장에 2부면 가운데 자르는 선.
// 학생 앱 '사진으로 답 채우기'가 이 종이를 읽기 쉽게: 번호를 크게, 칸을 또렷하게.
import { TBMark } from "@/components/print/WorksheetDesign";
import { planAnswerSheet, SHEET_CUT_MM, SHEET_HEAD_MM, SHEET_PAGE_H_MM, SHEET_ROW_MM } from "@/lib/answer-sheet";

export interface AnswerSheetItem {
  number: number;
  choicesCount: number | null;
}

export const ANSWER_SHEET_CSS = `
.pd .as-copy{display:flex;flex-direction:column;overflow:hidden}
.pd .as-head{height:${SHEET_HEAD_MM - 3}mm;margin-bottom:3mm;border-bottom:.6mm solid var(--ac);display:flex;align-items:flex-end;justify-content:space-between;gap:4mm;padding-bottom:2mm}
.pd .as-ttl{min-width:0}
.pd .as-ttl small{display:block;font-size:8pt;font-weight:900;letter-spacing:.16em;color:var(--act)}
.pd .as-ttl b{display:block;font-size:14pt;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd .as-f{display:flex;gap:5mm;font-size:9pt;color:#444;align-items:flex-end;flex:none}
.pd .as-f span{display:flex;align-items:flex-end;gap:1.5mm;white-space:nowrap}
.pd .as-f i{display:inline-block;width:24mm;border-bottom:.3mm solid #888;height:5mm}
.pd .as-f i.s{width:12mm}
.pd .as-cols{display:grid;column-gap:8mm}
.pd .as-row{height:${SHEET_ROW_MM}mm;display:flex;align-items:center;gap:3mm;border-bottom:.25mm solid #e2e2e2}
.pd .as-no{width:9mm;font-size:12pt;font-weight:900;color:var(--act);text-align:right;flex:none}
.pd .as-ch{display:flex;gap:2.6mm}
.pd .as-ch span{width:6.2mm;height:6.2mm;border:.35mm solid #777;border-radius:50%;display:grid;place-items:center;font-size:8pt;color:#666;line-height:1}
.pd .as-box{flex:1;height:6.6mm;border:.35mm solid #888;border-radius:1mm}
.pd .as-cut{height:${SHEET_CUT_MM}mm;display:flex;align-items:center;gap:2mm;color:#aaa;font-size:8pt}
.pd .as-cut::before,.pd .as-cut::after{content:"";flex:1;border-top:.3mm dashed #bbb}
`;

function Copy({
  title,
  academy,
  items,
  columns,
  heightMm,
  part,
}: {
  title: string;
  academy: string;
  items: AnswerSheetItem[];
  columns: number[][];
  heightMm: number;
  part: string;
}) {
  return (
    <div className="as-copy" style={{ height: `${heightMm}mm` }} data-testid="answer-copy">
      <div className="as-head">
        <span className="flex items-end gap-[3mm] min-w-0">
          <TBMark size="9mm" />
          <span className="as-ttl">
            <small>
              {academy} · 답안지{part}
            </small>
            <b>{title}</b>
          </span>
        </span>
        <span className="as-f">
          <span>
            이름 <i />
          </span>
          <span>
            날짜 <i className="s" />
          </span>
          <span>
            맞은 개수 <i className="s" /> / {items.length}
          </span>
        </span>
      </div>
      <div className="as-cols" style={{ gridTemplateColumns: `repeat(${columns.length}, 1fr)` }}>
        {columns.map((col, ci) => (
          <div key={ci}>
            {col.map((idx) => {
              const it = items[idx];
              return (
                <div key={it.number} className="as-row" data-testid="answer-row">
                  <span className="as-no">{it.number}</span>
                  {it.choicesCount ? (
                    <span className="as-ch">
                      {Array.from({ length: it.choicesCount }, (_, k) => (
                        <span key={k}>{k + 1}</span>
                      ))}
                    </span>
                  ) : (
                    <span className="as-box" />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// 종이(section)들을 돌려준다. paperClass·paperStyle은 학습지 인쇄의 종이 모양(디자인·색)을 그대로 받는다.
export default function AnswerSheetPages({
  title,
  academy,
  items,
  paperClass,
  paperStyle,
}: {
  title: string;
  academy: string;
  items: AnswerSheetItem[];
  paperClass: string;
  paperStyle: React.CSSProperties;
}) {
  const plan = planAnswerSheet(items.length);
  const style = { ...paperStyle, height: `${SHEET_PAGE_H_MM}mm`, overflow: "hidden" } as React.CSSProperties;
  const half = (SHEET_PAGE_H_MM - SHEET_CUT_MM) / 2;
  return (
    <>
      {plan.pages.map((columns, pi) => {
        const part = plan.pages.length > 1 ? ` (${pi + 1}/${plan.pages.length})` : "";
        return (
          <section key={pi} className={paperClass} style={style} data-kind="answer-sheet">
            {plan.perPage === 2 ? (
              <>
                <Copy title={title} academy={academy} items={items} columns={columns} heightMm={half} part={part} />
                <div className="as-cut">✂ 자르는 선</div>
                <Copy title={title} academy={academy} items={items} columns={columns} heightMm={half} part={part} />
              </>
            ) : (
              <Copy title={title} academy={academy} items={items} columns={columns} heightMm={SHEET_PAGE_H_MM} part={part} />
            )}
          </section>
        );
      })}
    </>
  );
}
