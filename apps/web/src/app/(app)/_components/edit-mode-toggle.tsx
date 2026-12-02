"use client";

/**
 * Same pill-switch style Fund Exchange originally had as its own inline
 * "Edit Mode" toggle (now removed in favor of this one). Lives in the nav's
 * settings menu and reads/writes the app-wide flag from `EditModeProvider`
 * (see `edit-mode-context.tsx`), so it's shared and persists across page
 * navigation instead of resetting per page.
 */
export function EditModeToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm font-medium">
      <span>Edit Mode</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 hover:brightness-95 active:brightness-90 ${
          checked ? "bg-primary" : "bg-muted"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-150 ${
            checked ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </label>
  );
}
