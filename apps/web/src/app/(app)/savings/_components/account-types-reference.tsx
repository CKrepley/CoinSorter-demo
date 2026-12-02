import {
  ACCOUNT_TIER_LABELS,
  ACCOUNT_TYPES,
} from "../_lib/account-types";

const card = "rounded-xl border bg-card shadow-sm";

const TIER_ORDER = [1, 2, 3, 4] as const;

/**
 * Plain reference/definition list of real-world savings & investment
 * account containers, grouped by risk tier — purely informational for now
 * (no data entry, no link to the calculator below). Scope intentionally
 * kept minimal until there's a clearer idea of what this should become.
 */
export function AccountTypesReference() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {TIER_ORDER.map((tier) => (
        <div key={tier} className={`${card} flex flex-col gap-3 p-5`}>
          <h3 className="text-sm font-semibold">{ACCOUNT_TIER_LABELS[tier]}</h3>
          <dl className="flex flex-col gap-3">
            {ACCOUNT_TYPES.filter((option) => option.tier === tier).map(
              (option) => (
                <div key={option.id}>
                  <dt className="text-sm font-medium">{option.label}</dt>
                  <dd className="text-muted-foreground text-sm">
                    {option.description}
                  </dd>
                </div>
              ),
            )}
          </dl>
        </div>
      ))}
    </div>
  );
}
