// 학습지 인쇄 디자인 조각들(머리말·꼬리말·견출지·문항 머리·빠른답지·해설지).
// 모양은 design-css.ts, 디자인·색 목록은 lib/print-design.ts.
import type { ReactNode } from "react";
import MathText from "@/components/MathText";
import { answerView } from "@/lib/math-answer-view";
import type { DesignId, SheetUnit } from "@/lib/print-design";

// 학원 로고(원장님이 주신 T&B 로고를 그대로 옮겨 그림). 학습지 색을 바꿔도 로고 색은 그대로.
export function TBMark({ size = "9mm" }: { size?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="T&B 로고">
      <circle cx="50" cy="50" r="50" fill="#133627" />
      <g fill="#ece8e1">
        <path d="M12.5 16.2H53V18.1H12.5ZM29.7 18.1H33.6V71H29.7Z" />
        <path
          fillRule="evenodd"
          d="M54.7 46H72C80 46 83.2 50.2 83.2 56.4C83.2 61.8 80 65.8 75.4 67.4C82.4 68.6 87.4 73 87.4 80C87.4 88 81.4 92.5 72.4 92.5H54.7ZM58.7 47.9H70.8C76.4 47.9 79 51.2 79 56.5C79 62.4 76 66.4 70.2 66.4H58.7ZM58.7 68.5H71.2C79 68.5 83.1 73 83.1 80C83.1 87 79 90.6 71.6 90.6H58.7Z"
        />
        <text x="37" y="72" fontSize="19" fontFamily="'Noto Serif KR', 'Times New Roman', serif">
          &amp;
        </text>
      </g>
    </svg>
  );
}

function Logo({ academy }: { academy: string }) {
  return (
    <span className="pd-logo">
      <TBMark />
      <span>
        <b>{academy}</b>
        <small>MATH ACADEMY</small>
      </span>
    </span>
  );
}

function Fields({ totalPoints }: { totalPoints: number }) {
  return (
    <div className="pd-fields">
      <span>
        날짜<i className="s" />
      </span>
      <span>
        이름<i />
      </span>
      <span>
        점수<i className="s" />/ {totalPoints}
      </span>
    </div>
  );
}

function Badge({ unit }: { unit: SheetUnit }) {
  return <div className={`pd-badge ${unit.badge.length > 2 ? "sm" : ""}`}>{unit.badge}</div>;
}

// 첫 쪽(또는 빠른답지·해설지 첫머리) 큰 머리말. fields=false면 이름·점수 칸을 뺀다.
export function FirstHeader({
  design,
  unit,
  title,
  academy,
  totalPoints,
  fields = true,
  heightMm,
}: {
  design: DesignId;
  unit: SheetUnit;
  title: string;
  academy: string;
  totalPoints: number;
  fields?: boolean;
  heightMm: number;
}) {
  const titleBlock = (
    <div className="min-w-0">
      <div className="pd-crumb">{unit.crumb}</div>
      <div className="pd-title">{title}</div>
    </div>
  );
  return (
    <header className="pd-fit" style={{ height: `${heightMm}mm` }}>
      {design === "D" && (
        <>
          <div className="pd-head">
            <Badge unit={unit} />
            {titleBlock}
            <Logo academy={academy} />
          </div>
          {fields && (
            <div className="pd-strip">
              <div>
                <b>날짜</b>
                <span>&nbsp;&nbsp;월&nbsp;&nbsp;&nbsp;&nbsp;일</span>
              </div>
              <div>
                <b>이름</b>
              </div>
              <div>
                <b>점수</b>
                <em>/ {totalPoints}</em>
              </div>
            </div>
          )}
        </>
      )}
      {design === "J" && (
        <>
          <div className="pd-head">
            {titleBlock}
            <Badge unit={unit} />
          </div>
          <div className="pd-row">
            {fields ? <Fields totalPoints={totalPoints} /> : <span />}
            <Logo academy={academy} />
          </div>
        </>
      )}
      {design === "O" && (
        <>
          <div className="pd-head">
            {titleBlock}
            <Logo academy={academy} />
          </div>
          {fields && (
            <div className="pd-row">
              <Fields totalPoints={totalPoints} />
            </div>
          )}
        </>
      )}
    </header>
  );
}

// 둘째 쪽부터 작은 머리
export function NextHeader({
  unit,
  title,
  academy,
  page,
  total,
  heightMm,
}: {
  unit: SheetUnit;
  title: string;
  academy: string;
  page: number;
  total: number;
  heightMm: number;
}) {
  return (
    <header className="pd-fit" style={{ height: `${heightMm}mm` }}>
      <div className="pd-next">
        <span className="min-w-0 truncate">
          <b>{unit.badge}</b>
          {academy} · {title}
        </span>
        <span>
          {page} / {total}
        </span>
      </div>
    </header>
  );
}

// mirror(양면 인쇄)면 짝수 쪽(책의 왼쪽 쪽)은 쪽 번호를 왼쪽 끝에 둔다 → 쪽 번호가 늘 바깥쪽
export function isLeftPage(page: number, mirror: boolean): boolean {
  return mirror && page % 2 === 0;
}

export function Footer({ academy, title, page, mirror = false }: { academy: string; title: string; page: number; mirror?: boolean }) {
  return (
    <div className={`pd-foot${isLeftPage(page, mirror) ? " pd-foot-l" : ""}`}>
      <span className="truncate">
        {academy} · {title}
      </span>
      <span className="pd-pg">{page}</span>
    </div>
  );
}

// D 교재형만: 종이 바깥쪽 끝 색 견출지(보통은 오른쪽 끝, 양면 인쇄의 짝수 쪽은 왼쪽 끝)
export function Thumb({ design, unit, left = false }: { design: DesignId; unit: SheetUnit; left?: boolean }) {
  return design === "D" ? <div className={`pd-thumb${left ? " pd-thumb-l" : ""}`}>{unit.thumb}</div> : null;
}

export function numberLabel(design: DesignId, n: number): ReactNode {
  const two = String(n).padStart(2, "0");
  if (design === "J")
    return (
      <>
        <small>Q.</small>
        {two}
      </>
    );
  if (design === "O") return `No.${n}`;
  return two;
}

// 문항 머리: 번호 · 유형 · ○△✕ 자기 체크
export function ProblemHead({ design, n, typeName }: { design: DesignId; n: number; typeName: string | null }) {
  return (
    <div className="pd-qh">
      <span className="pd-no">{numberLabel(design, n)}</span>
      {typeName && <span className="pd-typ">{typeName}</span>}
      <span className="pd-chk" aria-hidden>
        <span>○</span>
        <span>△</span>
        <span>✕</span>
      </span>
    </div>
  );
}

export interface SheetItem {
  number: number;
  answer: string;
  solution: string | null;
  typeName: string | null;
}

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

// 칸에 들어가지 않는 긴 정답(조건식·여러 줄 수식 등)은 칸에 "※ 아래"만 적고 표 밑에 따로 적는다
export function isLongAnswer(answer: string): boolean {
  return /\\begin\{/.test(answer) || answer.replace(/\s+/g, "").length > 18;
}

function AnswerCell({ answer }: { answer: string }) {
  return isLongAnswer(answer) ? <span className="pd-qa-more">※ 아래</span> : <MathText text={answerView(answer)} />;
}

function LongAnswers({ items }: { items: SheetItem[] }) {
  const long = items.filter((it) => isLongAnswer(it.answer));
  if (!long.length) return null;
  return (
    <div className="pd-qa-long">
      {long.map((it) => (
        <div key={it.number}>
          <b>{it.number}번</b>
          <MathText text={answerView(it.answer)} />
        </div>
      ))}
    </div>
  );
}

// 빠른답지: D·J는 10문항씩 표, O는 둥근 칸
export function AnswerGrid({ design, items }: { design: DesignId; items: SheetItem[] }) {
  if (design === "O")
    return (
      <>
        <div className="pd-qa-grid">
          {items.map((it) => (
            <div key={it.number}>
              <i>{it.number}</i>
              <span className="min-w-0">
                <AnswerCell answer={it.answer} />
              </span>
            </div>
          ))}
        </div>
        <LongAnswers items={items} />
      </>
    );
  return (
    <>
      {chunk(items, 10).map((row, ri) => (
        <table key={ri} className="pd-qa">
          <thead>
            <tr>
              {row.map((it) => (
                <th key={it.number}>{it.number}</th>
              ))}
              {Array.from({ length: 10 - row.length }, (_, k) => (
                <th key={`e${k}`} />
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {row.map((it) => (
                <td key={it.number}>
                  <AnswerCell answer={it.answer} />
                </td>
              ))}
              {Array.from({ length: 10 - row.length }, (_, k) => (
                <td key={`e${k}`} />
              ))}
            </tr>
          </tbody>
        </table>
      ))}
      <LongAnswers items={items} />
    </>
  );
}

// 해설지: 두 단으로 흘러가며, 문항이 단·쪽 경계에서 잘리지 않게
export function SolutionList({ design, items }: { design: DesignId; items: SheetItem[] }) {
  return (
    <div className="pd-sols">
      {items.map((it) => (
        <div key={it.number} className="pd-sol sol-item">
          <div className="pd-solh">
            <span className="pd-no">{numberLabel(design, it.number)}</span>
            <span className="pd-ans">
              정답 <MathText text={answerView(it.answer)} />
            </span>
            {it.typeName && <span className="pd-typ">{it.typeName}</span>}
          </div>
          {it.solution ? (
            <div className="whitespace-pre-wrap">
              <MathText text={it.solution} />
            </div>
          ) : (
            <div className="text-gray-400 text-[9pt]">(해설 없음 — 문제은행에서 해설을 넣을 수 있어요)</div>
          )}
        </div>
      ))}
    </div>
  );
}
