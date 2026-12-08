"use client";

import { useState } from "react";
import MathText from "@/components/MathText";
import { answerView } from "@/lib/math-answer-view";

// 정답 칸: 평소에는 해설처럼 수식 모양(쌓인 분수·루트)으로 보이고, 누르면 글자 칸(8/3cm)으로 바뀌어 고친다.
// 빈 칸·고치는 중에는 그냥 글자 칸.
export default function AnswerInput({
  value,
  onChange,
  className = "",
  id,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  id?: string;
  ariaLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  if (editing || !value.trim()) {
    return (
      <input
        id={id}
        aria-label={ariaLabel}
        value={value}
        autoFocus={editing}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className={className}
      />
    );
  }
  return (
    <button
      type="button"
      id={id}
      aria-label={ariaLabel ? `${ariaLabel} 고치기` : "정답 고치기"}
      title="눌러서 고치기"
      data-testid="answer-math"
      onClick={() => setEditing(true)}
      className={`${className} text-left cursor-text inline-flex items-center min-h-[1.9rem]`}
    >
      <MathText text={answerView(value)} />
    </button>
  );
}
