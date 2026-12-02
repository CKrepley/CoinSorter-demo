"use client";

import { useEditMode } from "./edit-mode-context";

/** A labeled on/off switch — shared by the Distribution page's Sweep and
 * Funds Day Transfer sections (both singleton settings rows with one
 * Enabled/Disabled toggle). The label and switch both only appear in Edit Mode. */
export function EnabledSwitch({
  enabled,
  onToggle,
  label = "sweep",
}: {
  enabled: boolean;
  onToggle: () => void;
  /** Used only in the aria-label/title (e.g. "Disable sweep") — name the
   * thing being toggled. */
  label?: string;
}) {
  const { editMode } = useEditMode();
  if (!editMode) return null;
  return (
    <label className="flex shrink-0 items-center gap-2 text-sm font-medium">
      <span>{enabled ? "Enabled" : "Disabled"}</span>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={enabled ? `Disable ${label}` : `Enable ${label}`}
        title={enabled ? `Disable ${label}` : `Enable ${label}`}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 hover:brightness-95 active:brightness-90 ${
          enabled ? "bg-primary" : "bg-muted-foreground/30"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-150 ${
            enabled ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </label>
  );
}
