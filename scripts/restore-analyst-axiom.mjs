import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { applyPresentation, comparableOriginal, sha256 } from './analyst-axiom-presentation.mjs';
import { AGENT_ASSEMBLY_REPAIRS } from './analyst-axiom-assembly-repair.mjs';
import { COUNTRY_SCROLL_REPAIRS } from './analyst-axiom-country-scroll-repair.mjs';

// Rebuilds the Analyst Workspace copy of Axiom Forge from the original application's source.
// The original's behavior, content and sequence are copied unchanged. Only the presentation
// substitutions below are applied (the purple logo, responsive header and mode-card layout,
// and the report logo), plus the listed repairs of original defects.
// Usage: node scripts/restore-analyst-axiom.mjs <original-app-directory>

const ORIGINAL = {
  name: 'Axiom-Forge-MVP-clone--NGIC--740',
  archive: 'axiom-forge-mvp-clone--ngic--740-clone-335.zip',
  receivedAt: '2026-10-01',
};
const ADDITIONS = ['components/ui/ReportLogo.jsx'];
const reportLogoImport = (after) => ({ from: `${after}\n`, to: `${after}\nimport { ReportLogo } from './ui/ReportLogo';\n` });

const PRESENTATION = {
  'App.jsx': [
    { pattern: "const logoUrl =\\n  'https://[^']+';", to: "const logoUrl = '/axiomforge-logo-purple.png';" },
    {
      from: `    <div className="relative group">
      <div className="absolute inset-0 bg-axiom-gold/30 blur-2xl group-hover:bg-axiom-gold/50 transition-all duration-1000" />

      {logoFailed ? (`,
      to: `    <div className="relative h-14 w-14 shrink-0">
      {logoFailed ? (`,
    },
    {
      from: 'tracking-[-0.12em] text-axiom-obsidian shadow-[0_0_40px_rgba(212,175,55,0.4)]"',
      to: 'tracking-[-0.12em] text-axiom-obsidian"',
    },
    {
      from: `          alt="AxiomForge"
          onError={() => setLogoFailed(true)}
          className="relative h-14 w-14 rounded object-cover bg-gold-gradient shadow-[0_0_40px_rgba(212,175,55,0.4)]"`,
      to: `          alt="AxiomForge"
          width={56}
          height={56}
          onError={() => setLogoFailed(true)}
          className="block h-14 w-14 rounded object-contain"`,
    },
    {
      from: `      <header className="z-20 flex h-24 items-center justify-between border-b border-axiom-gold/5 bg-axiom-obsidian/90 px-14 backdrop-blur-2xl">
        <div className="flex items-center gap-8">`,
      to: `      <header className="z-20 flex min-h-24 flex-wrap items-center justify-between gap-4 border-b border-axiom-gold/5 bg-axiom-obsidian/90 px-4 py-4 backdrop-blur-2xl md:h-24 md:flex-nowrap md:gap-10 md:px-14 md:py-0">
        <div className="flex shrink-0 items-center gap-8">`,
    },
    {
      from: `        <div className="flex items-center gap-10">
          <nav className="flex items-center rounded-full border border-white/5 bg-axiom-charcoal/50 p-1">`,
      to: `        <div className="flex w-full min-w-0 items-center justify-between gap-4 md:w-auto md:justify-end md:gap-10">
          <nav className="flex min-w-0 flex-1 items-center overflow-x-auto rounded-full border border-white/5 bg-axiom-charcoal/50 p-1 [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-track]:bg-axiom-obsidian [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-axiom-gold/50 [&::-webkit-scrollbar-thumb:hover]:bg-axiom-gold [&::-webkit-scrollbar-button]:hidden [@supports_not_selector(::-webkit-scrollbar)]:[scrollbar-width:thin] [@supports_not_selector(::-webkit-scrollbar)]:[scrollbar-color:var(--color-axiom-gold)_var(--color-axiom-obsidian)]">`,
    },
  ],
  'components/GeneratorModeSelector.jsx': [
    { from: '<div className="w-full max-w-6xl mx-auto px-14 py-20">', to: '<div className="w-full max-w-6xl mx-auto px-6 py-12 sm:px-14 sm:py-20">' },
    { from: '<div className="grid grid-cols-2 gap-10">', to: '<div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-10">' },
    {
      from: 'className="relative p-12 rounded-3xl border-2 border-white/5 bg-axiom-charcoal/30 hover:border-axiom-gold/30 transition-all duration-700 group overflow-hidden"',
      to: 'className="relative rounded-3xl border-2 border-white/5 bg-axiom-charcoal/30 p-7 transition-all duration-700 group overflow-hidden sm:p-12"',
      count: 2,
    },
  ],
  'components/RightPanel.jsx': [
    reportLogoImport("import { ForgeLoader } from './ui/ForgeLoader';"),
    {
      from: '        <div className="text-slate-300 whitespace-pre-wrap relative z-10">',
      to: '        <ReportLogo />\n        <div className="text-slate-300 whitespace-pre-wrap relative z-10">',
    },
  ],
  'components/PromptAnalysis.jsx': [
    reportLogoImport("import { SafetyWarning } from './ui/SafetyWarning';"),
    { from: '              {/* Summary Header */}', to: '              <ReportLogo />\n              {/* Summary Header */}' },
  ],
  'components/PromptReverseEngineering.jsx': [
    reportLogoImport("import { SafetyWarning } from './ui/SafetyWarning';"),
    { from: '              {/* Profile Overview */}', to: '              <ReportLogo />\n              {/* Profile Overview */}' },
  ],
};

// Defects in the original that stop its own workflow. Each repair keeps the original's generated content.
const REPAIRS = {
  'App.jsx': [{
    reason: 'Reverse Engineering → Send to Generator threw "Cannot read properties of undefined (reading \'tone\')" because the original reverse engine returns plain text where the handoff read nested objects.',
    from: `  const handleReconstructionLoad = (reconstructionData) => {
    setPromptData((previous) => ({
      ...previous,
      intent: {
        ...previous.intent,
        objective: reconstructionData.intent.task,
        deliverable: reconstructionData.intent.deliverable
      },
      persona: {
        ...previous.persona,
        perspective: reconstructionData.persona.role,
        expertise: reconstructionData.persona.seniority,
        domain: reconstructionData.persona.domain
      },
      recipient: reconstructionData.recipient,
      style: {
        ...previous.style,
        tone: reconstructionData.style.tone
      }
    }));`,
    to: `  const handleReconstructionLoad = (reconstructionData) => {
    const intent = typeof reconstructionData.intent === 'object'
      ? reconstructionData.intent
      : { task: reconstructionData.intent, deliverable: reconstructionData.deliverable };
    const persona = typeof reconstructionData.persona === 'object'
      ? reconstructionData.persona
      : {
          role: reconstructionData.persona,
          seniority: reconstructionData.seniority,
          domain: reconstructionData.domain
        };
    const recipient = typeof reconstructionData.recipient === 'object'
      ? reconstructionData.recipient
      : { type: 'Human', audience: reconstructionData.recipient };
    const style = typeof reconstructionData.style === 'object'
      ? reconstructionData.style
      : { tone: reconstructionData.tone };

    setPromptData((previous) => ({
      ...previous,
      intent: {
        ...previous.intent,
        objective: intent?.task || previous.intent.objective,
        deliverable: intent?.deliverable || previous.intent.deliverable
      },
      persona: {
        ...previous.persona,
        perspective: persona?.role || previous.persona.perspective,
        expertise: persona?.seniority || previous.persona.expertise,
        domain: persona?.domain || previous.persona.domain
      },
      recipient: {
        ...previous.recipient,
        ...recipient
      },
      style: {
        ...previous.style,
        tone: style?.tone || previous.style.tone
      }
    }));`,
  }],
};

for (const repairs of [AGENT_ASSEMBLY_REPAIRS, COUNTRY_SCROLL_REPAIRS]) {
  for (const [path, entries] of Object.entries(repairs)) REPAIRS[path] = [...(REPAIRS[path] ?? []), ...entries];
}

const files = directory => readdirSync(directory).flatMap(name => {
  const path = join(directory, name);
  return statSync(path).isDirectory() ? files(path) : [path];
});

const source = process.argv[2];
if (!source) {
  console.error('Usage: node scripts/restore-analyst-axiom.mjs <original-app-directory>');
  process.exit(1);
}
const root = new URL('..', import.meta.url).pathname;
const target = join(root, 'vendor/axiom-forge/app/axiom');
const originals = files(join(source, 'src')).map(path => relative(join(source, 'src'), path)).sort();
const unused = [...Object.keys(PRESENTATION), ...Object.keys(REPAIRS)].filter(path => !originals.includes(path));
if (unused.length) throw new Error(`Targets missing from the original: ${unused.join(', ')}`);

const manifest = { ...ORIGINAL, target: 'vendor/axiom-forge/app/axiom', sourceRoot: 'src', files: {}, project: {}, additions: ADDITIONS, presentation: PRESENTATION, repairs: REPAIRS };
for (const path of originals) {
  const original = readFileSync(join(source, 'src', path), 'utf8');
  const entries = [...(PRESENTATION[path] ?? []), ...(REPAIRS[path] ?? [])];
  mkdirSync(dirname(join(target, path)), { recursive: true });
  writeFileSync(join(target, path), applyPresentation(original, entries));
  manifest.files[path] = { sha256: sha256(original), ...(entries?.some(entry => entry.pattern) ? { comparisonSha256: sha256(comparableOriginal(original, entries)) } : {}) };
}
for (const path of files(source).map(path => relative(source, path)).filter(path => !path.startsWith('src/')).sort()) {
  manifest.project[path] = sha256(readFileSync(join(source, path)));
}
for (const path of files(target).map(path => relative(target, path))) {
  if (!originals.includes(path) && !ADDITIONS.includes(path)) rmSync(join(target, path));
}
writeFileSync(join(root, 'vendor/axiom-forge-original.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Restored ${originals.length} original Axiom Forge files with presentation substitutions and ${Object.values(REPAIRS).flat().length} recorded repair.`);
