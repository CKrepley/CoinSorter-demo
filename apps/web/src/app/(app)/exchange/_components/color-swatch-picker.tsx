"use client";

import { useState } from "react";

import { GROUP_COLORS } from "../_lib/colors";

export function ColorSwatchPicker({
  defaultValue,
  autoLabel = "Auto",
  onChange,
}: {
  defaultValue?: number | null;
  autoLabel?: string;
  onChange: (value: number | null) => void;
}) {
  const [selected, setSelected] = useState<number | null>(defaultValue ?? null);

  function select(value: number | null) {
    setSelected(value);
    onChange(value);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => select(null)}
        className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition active:scale-95 ${
          selected === null
            ? "border-primary bg-primary text-primary-foreground"
            : "border-input text-muted-foreground hover:border-primary"
        }`}
      >
        {autoLabel}
      </button>
      {GROUP_COLORS.map((color, index) => (
        <button
          key={color}
          type="button"
          aria-label={`Color ${index + 1}`}
          onClick={() => select(index)}
          className="h-7 w-7 cursor-pointer rounded-full transition hover:brightness-110 active:scale-90"
          style={{
            backgroundColor: color,
            outline: selected === index ? "2px solid var(--ring)" : "2px solid transparent",
            outlineOffset: 2,
          }}
        />
      ))}
    </div>
  );
}
