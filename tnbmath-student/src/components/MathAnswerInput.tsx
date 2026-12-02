import { useRef, useState } from "react";
import MathText from "./MathText";
import { answerDisplay } from "../lib/math-preview";

// 주관식 답 입력칸 + 수식 버튼 + 미리보기.
// 휴대폰 키보드로 치기 어려운 √, π, 분수, 제곱, 부등호를 버튼으로 넣는다(커서 자리에).
const KEYS: { label: string; insert: string; aria: string }[] = [
  { label: "a/b", insert: "/", aria: "분수" },
  { label: "√", insert: "√(", aria: "루트" },
  { label: "π", insert: "π", aria: "파이" },
  { label: "x²", insert: "^", aria: "제곱" },
  { label: "(", insert: "(", aria: "여는 괄호" },
  { label: ")", insert: ")", aria: "닫는 괄호" },
  { label: "−", insert: "-", aria: "빼기" },
  { label: "x", insert: "x", aria: "문자 x" },
  { label: "≤", insert: "≤", aria: "작거나 같다" },
  { label: "≥", insert: "≥", aria: "크거나 같다" },
  { label: "<", insert: "<", aria: "작다" },
  { label: ">", insert: ">", aria: "크다" },
  { label: ",", insert: ", ", aria: "쉼표(답이 여러 개)" },
];

export default function MathAnswerInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);

  function insert(text: string) {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    // 넣은 글자 뒤로 커서를 옮긴다
    requestAnimationFrame(() => {
      el?.focus();
      const pos = start + text.length;
      el?.setSelectionRange(pos, pos);
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          // 다른 칸으로 옮기면 이 칸의 수식 버튼은 닫는다(버튼은 누를 때 커서를 빼앗지 않으므로 닫히지 않는다)
          onBlur={() => setOpen(false)}
          placeholder="답 입력 (예: 12, 1/2, 2√3)"
          aria-label={label}
          inputMode="text"
          autoComplete="off"
          className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-2 text-base"
        />
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            setOpen((o) => !o);
            ref.current?.focus();
          }}
          className={`px-3 rounded-lg text-sm border ${open ? "bg-[#245B3E] text-white border-[#245B3E]" : "border-gray-300 text-gray-600"}`}
          aria-label="수식 버튼 열기/닫기"
        >
          √π
        </button>
      </div>
      {open && (
        <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="수식 버튼">
          {KEYS.map((k) => (
            <button
              key={k.label}
              type="button"
              onPointerDown={(e) => e.preventDefault()} // 입력칸 커서를 잃지 않게(마우스·터치 모두)
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(k.insert)}
              aria-label={k.aria}
              className="h-9 rounded-lg bg-gray-100 text-gray-800 text-sm font-medium active:bg-gray-200"
            >
              {k.label}
            </button>
          ))}
          <button
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange(value.slice(0, -1))}
            aria-label="한 글자 지우기"
            className="h-9 rounded-lg bg-gray-100 text-gray-800 text-sm active:bg-gray-200"
          >
            ⌫
          </button>
        </div>
      )}
      {value.trim() && (
        <p className="text-sm text-gray-600 bg-gray-50 rounded-lg px-3 py-1.5">
          미리보기: <MathText text={answerDisplay(value)} />
        </p>
      )}
    </div>
  );
}
