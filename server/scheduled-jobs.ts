// Settings › Scheduled Jobs on the desktop. The cloud fires each job's once-a-minute tick through BullMQ (Redis);
// the desktop has no Redis, so this timer calls the same tick (runDueTenants) in process. Each account's own
// schedule, pause state and run history work exactly as in the cloud (posibli-integration
// server/platform/scheduled-job-runs.ts).
//
// Only jobs that work on local data. Not here: online payments reconciliation and the marketplace jobs (cut from
// the desktop) and POS inbound sync (needs Loyverse). SCHEDULED_JOBS_AVAILABLE hides those from the page.
import { runDueTenants, markJobStarted, markJobStopped, type TenantJobSpec } from "../../posibli-integration/server/platform/scheduled-job-runs";
import * as lowStock from "../../posibli-integration/server/services/low-stock-check-queue";
import * as promotions from "../../posibli-integration/server/promotions/promotions-job";
import * as forecast from "../../posibli-integration/server/sales/forecast-accuracy-job";
import { runForecastAccuracyForTenant } from "../../posibli-integration/server/sales/forecast-runs";
import * as stockAlerts from "../../posibli-integration/server/inventory/stock-alerts-job";

export const DESKTOP_JOBS: TenantJobSpec[] = [
  { jobKey: lowStock.JOB_KEY, defaultPattern: lowStock.DEFAULT_PATTERN, runForOwner: (o) => lowStock.runLowStockCheckForOwner(o) },
  { jobKey: promotions.JOB_KEY, defaultPattern: promotions.DEFAULT_PATTERN, runForOwner: (o) => promotions.runPromotionsMaintenanceForOwner(o) },
  { jobKey: forecast.JOB_KEY, defaultPattern: forecast.DEFAULT_PATTERN, runForOwner: (o) => runForecastAccuracyForTenant(o) },
  { jobKey: stockAlerts.JOB_KEY, defaultPattern: stockAlerts.DEFAULT_PATTERN, runForOwner: (o) => stockAlerts.runStockAlertsForOwner(o) },
];

const TICK_MS = 60_000;

/** Marks the jobs as running on this server and starts the tick. Returns a stop function. */
export function startDesktopScheduledJobs(log: (m: string) => void = console.log): () => void {
  for (const job of DESKTOP_JOBS) markJobStarted(job.jobKey);
  let running = false;
  const tick = async () => {
    if (running) return; // a slow tick (big catalogue) never overlaps the next one
    running = true;
    try {
      // One after another, like the cloud's separate workers: SQLite has one writer.
      for (const job of DESKTOP_JOBS) {
        try {
          await runDueTenants(job);
        } catch (e) {
          console.error(`[scheduled-jobs] tick for "${job.jobKey}" failed:`, (e as Error)?.message ?? e);
        }
      }
    } finally {
      running = false;
    }
  };
  // First tick shortly after start (catches a slot missed while the PC was off, within the 15-minute catch-up).
  const first = setTimeout(tick, 15_000);
  const timer = setInterval(tick, TICK_MS);
  first.unref?.();
  timer.unref?.();
  log(`scheduled jobs: ${DESKTOP_JOBS.map((j) => j.jobKey).join(", ")}`);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
    for (const job of DESKTOP_JOBS) markJobStopped(job.jobKey);
  };
}
