import { partnerOf, type TeamInfo } from '@two-down/game';

/**
 * What to call each team nobody has joined yet, by team id, when there are
 * several: "New partner" for all of them wouldn't say which is which. One sent
 * with a hint goes by its word, and any still alike are numbered.
 */
export function openInviteLabels(all: readonly TeamInfo[]): Map<string, string> {
  const open = all.filter((t) => t.names[partnerOf(t.seat)] === null);
  const labels = new Map<string, string>();
  if (open.length < 2) return labels;
  const used = new Map<string, number>();
  for (const t of open) {
    const label = t.hint ? `${t.hint.word.toUpperCase()} invite` : 'New partner';
    const n = (used.get(label) ?? 0) + 1;
    used.set(label, n);
    labels.set(t.id, n === 1 ? label : `${label} ${n}`);
  }
  return labels;
}
