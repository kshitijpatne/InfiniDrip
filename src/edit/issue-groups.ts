import type { SemanticEditIssue } from "./semantic-edit";

/** One size's exact wording of a check that failed there. */
export interface EditIssueRow {
  readonly size: string;
  readonly text: string;
}

/** What is wrong after a pattern edit, gathered across sizes: one seam or check with the sizes it fails in,
 * or (no rows) one issue that names no check. */
export interface EditIssueGroup {
  readonly title: string;
  readonly sizes: readonly string[];
  readonly rows: readonly EditIssueRow[];
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "XS", "XS and S", "XS, S and L". */
export function listSizes(sizes: readonly string[]): string {
  return sizes.length < 2 ? sizes.join("") : `${sizes.slice(0, -1).join(", ")} and ${sizes[sizes.length - 1]}`;
}

/** An issue's message with its size in front, unless the message already names the size. */
export function sizedIssueText(issue: SemanticEditIssue): string {
  const size = issue.sizeLabel;
  if (!size || new RegExp(`\\bsize ${escapeRegExp(size)}\\b`, "i").test(issue.message)) return issue.message;
  return `${size}: ${issue.message}`;
}

/** Issues that failed a named seam or check are gathered under it with the sizes they fail in, in the order the
 * sizes arrive; the others stay one line each, once. */
export function groupEditIssues(issues: readonly SemanticEditIssue[]): EditIssueGroup[] {
  const groups = new Map<string, { title: string; rows: EditIssueRow[] }>();
  for (const issue of issues) {
    const prefix = issue.checkName ? `${issue.checkName}: ` : null;
    const checked = issue.sizeLabel !== undefined && prefix !== null && issue.message.startsWith(prefix);
    const key = checked ? `check\u0000${issue.code}\u0000${issue.checkName}` : `line\u0000${sizedIssueText(issue)}`;
    const group = groups.get(key) ?? { title: checked ? issue.checkName! : sizedIssueText(issue), rows: [] };
    if (checked) group.rows.push({ size: issue.sizeLabel!, text: issue.message.slice(prefix!.length).replace(/\.$/, "") });
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    title: group.title, sizes: group.rows.map((row) => row.size), rows: group.rows,
  }));
}

/** "Button placket ↔ right front centre front (sizes XS, S, L and XL)". */
export function editIssueLine(group: EditIssueGroup): string {
  return group.sizes.length === 0 ? group.title
    : `${group.title} (size${group.sizes.length === 1 ? "" : "s"} ${listSizes(group.sizes)})`;
}

/** The one sentence that says what a pattern edit broke, for the blocker and the Guidance row. */
export function editIssueSummary(groups: readonly EditIssueGroup[]): string {
  return `Your pattern edit needs a fix: ${groups.map(editIssueLine).join("; ")}.`;
}

/** The exact per-size wording behind that sentence, one line per size and check. */
export function editIssueDetails(groups: readonly EditIssueGroup[]): string[] {
  return groups.flatMap((group) => group.rows.map((row) => `${group.title} — ${row.size}: ${row.text}`));
}

/** A style with its own size plan is edited at one internal size; its issues must not call that size "One size",
 * because the plan's own sizes (Base, Tall) are the ones the maker knows. */
export function withoutInternalSize(issues: readonly SemanticEditIssue[], internal = "One size"): readonly SemanticEditIssue[] {
  const named = new RegExp(`\\b([Ss])ize ${escapeRegExp(internal)}\\b`, "g");
  return issues.map((issue) => {
    if (issue.sizeLabel !== internal) return issue;
    const { sizeLabel: _dropped, ...rest } = issue;
    return { ...rest, message: issue.message.replace(named, (_all, s: string) => s === "S" ? "This size" : "this size") };
  });
}
