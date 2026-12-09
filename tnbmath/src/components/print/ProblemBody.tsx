// 문제 한 개(학습지 인쇄·책 인쇄 공용). 높이 재기에도 같은 것을 써서, 디자인이 바뀌어도 배치가 맞는다.
import MathText from "@/components/MathText";
import { stripFigurePlaceholder } from "@/lib/math-worksheet";
import type { DesignId } from "@/lib/print-design";
import { ProblemHead } from "@/components/print/WorksheetDesign";

export interface ProblemBodyItem {
  number: number;
  points: number;
  problemLatex: string | null;
  figureImageId: string | null;
  typeName: string | null;
}

export default function ProblemBody({
  it,
  design,
  showPoints,
  figureMaxH,
  onImageLoad,
}: {
  it: ProblemBodyItem;
  design: DesignId;
  showPoints: boolean;
  figureMaxH: string;
  onImageLoad?: () => void;
}) {
  const inner = (
    <>
      <ProblemHead design={design} n={it.number} typeName={it.typeName} />
      <div>
        <MathText text={it.figureImageId ? stripFigurePlaceholder(it.problemLatex!) : it.problemLatex!} />
        {showPoints && <span className="pd-pt">[{it.points}점]</span>}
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
    </>
  );
  return <div className="pd-q text-[10.5pt] leading-relaxed">{design === "O" ? <div className="pd-qbox">{inner}</div> : inner}</div>;
}
