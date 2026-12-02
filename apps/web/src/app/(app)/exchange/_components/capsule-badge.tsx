export function CapsuleBadge({
  color,
  count,
  icon,
  label,
  onClick,
  active,
}: {
  color: string;
  count: number;
  /** Shown above `label`, in the largest font — e.g. "$", "#", "★". */
  icon?: string;
  /** Shown between `icon` and `count`, in the smallest font — e.g. "Price". */
  label?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const stacked = icon != null || label != null;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 text-white transition ${
        onClick ? "cursor-pointer hover:brightness-110 active:scale-[0.96] active:brightness-95" : "cursor-default"
      } ${active ? "ring-2 ring-white ring-offset-2 ring-offset-background" : ""}`}
      style={{ backgroundColor: color, paddingTop: stacked ? 10 : 6, paddingBottom: stacked ? 10 : 6 }}
    >
      {icon && <span className="text-center text-2xl leading-none font-bold">{icon}</span>}
      {label && (
        <span className="text-center text-[10px] leading-tight font-semibold tracking-wide uppercase">
          {label}
        </span>
      )}
      <span className={stacked ? "text-lg font-bold" : "text-sm font-bold"}>{count}</span>
    </button>
  );
}
