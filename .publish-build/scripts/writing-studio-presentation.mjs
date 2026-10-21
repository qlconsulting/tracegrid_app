import { readFileSync } from 'node:fs';

const presentation = JSON.parse(readFileSync(new URL('../vendor/writing-studio-presentation.json', import.meta.url), 'utf8'));

/** Explicit owner-requested presentation changes; the original source archive stays intact. */
export function applyStudioPresentation(text, path) {
  for (const { before, after } of presentation.files[path] || []) {
    if (!text.includes(before) || text.indexOf(before) !== text.lastIndexOf(before)) {
      throw new Error(`Review the studio presentation substitution for ${path}; its source has changed.`);
    }
    text = text.replace(before, after);
  }
  return text;
}
