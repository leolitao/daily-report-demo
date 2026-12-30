import type { DailyReport } from "./report.js";

export function renderDailySummary(date: string, reports: DailyReport[]): string {
  const lines: string[] = [`# Daily Report ${date}`, ""];

  if (reports.length === 0) {
    lines.push(`No reports submitted for ${date}.`, "");
    return lines.join("\n");
  }

  lines.push("## Members", "");
  for (const report of reports) {
    lines.push(`### ${report.member}`);
    lines.push(`- completed: ${report.completed}`);
    lines.push(`- planned: ${report.planned}`);
    lines.push(`- blockers: ${report.blockers.length > 0 ? report.blockers : "(none)"}`);
    lines.push("");
  }

  lines.push("## Blockers", "");
  const blocked = reports.filter((report) => report.hasBlocker);
  if (blocked.length === 0) {
    lines.push("No blockers reported.", "");
  } else {
    for (const report of blocked) {
      lines.push(`- **${report.member}**: ${report.blockers}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}
