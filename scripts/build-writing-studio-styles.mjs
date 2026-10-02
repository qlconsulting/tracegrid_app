import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { brand } from './import-writing-studio.mjs';
const require = createRequire(import.meta.url);
const postcss = createRequire(require.resolve('next/package.json'))('postcss');
const input = process.argv[2];
if (!input) throw new Error('Supply the verified source globals.css');
const root = postcss.parse(brand(readFileSync(input, 'utf8')));
root.walkAtRules(rule => {
  if (['import','custom-variant','theme','apply'].includes(rule.name)) rule.remove();
  else if (rule.name === 'layer') rule.replaceWith(...rule.nodes);
});
root.walkRules(rule => {
  if (rule.parents) return;
  let parent = rule.parent, keyframes = false, nested = false;
  while (parent && parent !== root) {
    if (parent.type === 'atrule' && /keyframes$/.test(parent.name)) keyframes = true;
    if (parent.type === 'rule') nested = true;
    parent = parent.parent;
  }
  if (keyframes || nested) return;
  if (rule.selector === 'nextjs-portal') { rule.remove(); return; }
  if (rule.selector === ':root' || rule.selector === '.dark') rule.selector = ':where(.tracegrid-writing-studio, [data-governed-report-studio])';
  else if (rule.selector === 'html' || rule.selector === 'body') rule.selector = '.tracegrid-writing-studio';
  else if (rule.selector.includes('body.governed-report-printing')) return;
  else rule.selectors = rule.selectors.map(selector => selector.startsWith('[data-governed-report-') ? selector : `:where(.tracegrid-writing-studio, [data-governed-report-studio]) ${selector.replace(/^html\s+/, '')}`);
});
root.append('.tracegrid-writing-studio, [data-governed-report-studio] { font-family: "Zalando Sans SemiExpanded Variable", ui-sans-serif, system-ui, sans-serif; }');
writeFileSync('vendor/writing-studio/studio-styles.ts', '// Scoped source stylesheet. Regenerate with scripts/build-writing-studio-styles.mjs.\nexport const STUDIO_STYLES = '+JSON.stringify(root.toString())+';\n');
