"use client";

import { useState } from "react";

import { input } from "../_lib/styles";

function toTwoDecimals(value: string): string {
  const numeric = Number(value);
  return value !== "" && !Number.isNaN(numeric) ? numeric.toFixed(2) : value;
}

/**
 * Self-contained (uncontrolled) currency input: "$" prefix, always shown to
 * two decimal places. Ported from WishingWell_v2's MoneyInput, adapted to
 * speak milliunits at its public interface — value/defaultValue/onChange are
 * integer milliunits, and this is the only place the milliunits<->dollars
 * conversion happens for a plain form input.
 */
export function MoneyInput({
  name,
  defaultValueMilliunits,
  required,
  minMilliunits,
  onChange,
}: {
  name?: string;
  defaultValueMilliunits?: number | null;
  required?: boolean;
  minMilliunits?: number;
  onChange?: (milliunits: number | null) => void;
}) {
  const [value, setValue] = useState(
    defaultValueMilliunits != null ? toTwoDecimals((defaultValueMilliunits / 1000).toString()) : "",
  );

  function commit(next: string) {
    setValue(next);
    onChange?.(next.trim() === "" ? null : Math.round(Number(next) * 1000));
  }

  return (
    <div className="relative">
      <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm">
        $
      </span>
      <input
        name={name}
        type="number"
        step="0.01"
        required={required}
        min={minMilliunits != null ? minMilliunits / 1000 : undefined}
        value={value}
        onChange={(e) => commit(e.target.value)}
        onBlur={(e) => setValue(toTwoDecimals(e.target.value))}
        className={`${input} pl-6`}
      />
    </div>
  );
}
