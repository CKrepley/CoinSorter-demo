"use client";

import { useEditMode } from "../../_components/edit-mode-context";

/** The rule's Enabled/Disabled switch — shared between the read-only row
 * (top-right, next to the name) and the editing row (moved into the
 * Save/Cancel row via `RuleForm`'s `trailingContent`, so it lines up at the
 * same height as the buttons instead of towering over the whole form).
 * The label and switch both only appear in Edit Mode. */
export function RuleActiveToggle({
  isActive,
  onToggle,
}: {
  isActive: boolean;
  onToggle: () => void;
}) {
  const { editMode } = useEditMode();
  if (!editMode) return null;
  return (
    <label className="flex shrink-0 items-center gap-2 text-sm font-medium">
      <span>{isActive ? "Enabled" : "Disabled"}</span>
      <button
        type="button"
        role="switch"
        aria-checked={isActive}
        aria-label={isActive ? "Disable rule" : "Enable rule"}
        title={isActive ? "Disable rule" : "Enable rule"}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 hover:brightness-95 active:brightness-90 ${
          isActive ? "bg-primary" : "bg-muted-foreground/30"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-150 ${
            isActive ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </label>
  );
}
