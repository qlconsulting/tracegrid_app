/** Tell the operator whether the 3 of 5 cue threshold is met and which cues are still undetected. */
export function completenessStatus(count: number, missing: readonly string[]) {
  const unmet = missing.map(item => item.toUpperCase()).join(', ');
  if (count >= 5) return '5 / 5 cues detected. The 3 of 5 threshold is met. Full intake gives this run the most accurate plan alignment.';
  if (count >= 3) return `${count} / 5 cues detected. The 3 of 5 threshold is met. Still not detected: ${unmet}. Further intake makes plan alignment more accurate.`;
  const remaining = 3 - count;
  const need = remaining === 1 ? '1 more cue is required' : `${remaining} more cues are required`;
  return `${count} / 5 cues detected. ${need}. Still not detected: ${unmet}.`;
}
