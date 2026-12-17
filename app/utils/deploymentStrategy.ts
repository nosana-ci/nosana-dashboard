/** Market timeout window used to check pre-deploy funds for open-ended (`timeout: null`) deployments. */
export const MARKET_WINDOW_HOURS = 12;

const STRATEGY_LABELS: Record<string, string> = {
  INFINITE: "Always on",
  SCHEDULED: "Scheduled",
  "SIMPLE-EXTEND": "Simple extend",
  SIMPLE: "Run once",
};

/** Human-readable strategy label shared by the create summary and detail view. */
export function formatDeploymentStrategy(
  strategy: string | undefined | null,
): string {
  if (!strategy) return "-";
  const normalized = strategy.toUpperCase();
  if (normalized in STRATEGY_LABELS) return STRATEGY_LABELS[normalized]!;
  return strategy
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Formats a deployment's timeout (stored in minutes) for display:
 * null/undefined → "Runs until Stopped", otherwise "45m Timeout", "1h Timeout", "1h 30m Timeout".
 */
export function formatDeploymentTimeout(
  timeoutMinutes: number | null | undefined,
): string {
  if (timeoutMinutes == null) return "Runs until Stopped";
  if (timeoutMinutes < 60) return `${timeoutMinutes}m Timeout`;
  const hours = Math.floor(timeoutMinutes / 60);
  const mins = timeoutMinutes % 60;
  return mins ? `${hours}h ${mins}m Timeout` : `${hours}h Timeout`;
}

/**
 * Hours used to check pre-deploy funds: explicit duration when set, otherwise
 * the 12-hour market window for open-ended deployments.
 */
export function deploymentBillingHours(timeoutHours: number | null): number {
  return timeoutHours ?? MARKET_WINDOW_HOURS;
}
