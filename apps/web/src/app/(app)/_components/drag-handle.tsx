/**
 * Grip icon shown on the right edge of a row only while its list is in an
 * active reorder gesture. Callers mount this only when that's true — not
 * rendering it the rest of the time keeps rows from reserving layout space
 * for an icon nobody can see.
 *
 * Passing `onPointerDown` makes the handle itself a drag trigger — pressing
 * it starts the drag immediately instead of requiring the row's own
 * press-and-hold gesture (see `useReorderableList`'s `startDrag`). Omit it
 * to keep the icon purely decorative, as most callers do.
 */
export function DragHandle({
  active: _active,
  onPointerDown,
}: {
  active: true;
  onPointerDown?: (event: React.PointerEvent) => void;
}) {
  const icon = (
    <svg
      viewBox="0 0 20 20"
      className="text-muted-foreground h-5 w-5 shrink-0 opacity-100 transition-opacity"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="7" cy="5" r="1.5" />
      <circle cx="13" cy="5" r="1.5" />
      <circle cx="7" cy="10" r="1.5" />
      <circle cx="13" cy="10" r="1.5" />
      <circle cx="7" cy="15" r="1.5" />
      <circle cx="13" cy="15" r="1.5" />
    </svg>
  );

  if (!onPointerDown) return icon;

  return (
    <span
      role="button"
      aria-label="Drag to reorder"
      onPointerDown={onPointerDown}
      className="cursor-grab touch-none active:cursor-grabbing"
    >
      {icon}
    </span>
  );
}
