# Briefing decks

A briefing deck is a TraceGrid report laid out as slides for a briefing: shorter than the PDF, built from the issued report, and issued as a protected PDF like every TraceGrid document. The template is locked (`docs/governance/briefing-deck-lock.md`): only Quintin can change how a deck looks. What goes on the slides is free.

## Making one

A feature turns its report into a `DeckSpec` (`lib/tracegrid/briefing-deck/spec.ts`) and issues it:

```ts
import { issueBriefingDeck } from '@/lib/tracegrid/briefing-deck/issue';

const issued = await issueBriefingDeck({
  title: report.title, subtitle: 'Information Domain Analysis', date: issuedOn,
  marking: 'none',            // or 'cui', when the person issuing it marks it
  images: request.includeImages, // the intake's Images switch governs the PDF and the deck alike
  flag: 'LA',                 // ISO 3166-1 alpha-2, for a report about one country
  sources: report.sources.map(source => ({ text: `${source.publisher}, ${source.title} (${source.date})`, url: source.url })),
  sections: [
    { title: 'Bottom line', slides: [{ title: 'Bottom Line Up Front', rows: [{ cells: [{ block: { type: 'judgments', items: report.judgments.map(j => ({ text: j.text, confidence: j.confidence, cites: j.sourceNumbers })) } }] }] }] },
    { title: 'Culture', divider: true, slides: [/* … */] },
  ],
}, { surface: 'information-domain', issuedBy: actor.subject });
```

- **Slides** have up to three rows; rows share the content area's height by `weight`; each row has up to four cells sharing its width by `span`. Each cell holds one block.
- **Blocks**: `bullets` (a card, or a column with a colored header via `tone`), `judgments` (numbered, each with its confidence), `figures`, `bars`, `donut`, `line`, `timeline`, `table`, `callout`, `quote`, `tiles`, `facts`, `gaps`, `steps`, `layers`, `quadrant`, `orgchart`, `image` and `text`.
- **Citations**: give each statement the report's source numbers (`cites`); the slide's sources line lists them, and the Sources slide lists the report's sources in order.
- **Fitting**: the template sizes text within its type scale. What does not fit continues on a slide titled "(continued)"; nothing is dropped. A deck runs to at most 90 pages.
- **Images**: embedded only (`data:` URIs; the printer never fetches), and only when `images` is on. Use the sources' own images first. A licensed photo or an AI-generated image (`kind: 'licensed' | 'ai'`) only when no source image exists and it is certain to be accurate; an AI image is always labeled as one and never shows a real person, a specific event or a specific place as if photographed.
- **Markings**: TraceGrid never marks a deck on its own. `marking: 'cui'` puts "CUI" at the top and bottom of every slide, the overall marking on the title page, and `CUI_` at the start of the file name.
- **A deck adds nothing**: every statement comes from the issued report.

`deckDocument(spec)` (`lib/tracegrid/briefing-deck/render.ts`) returns the HTML without issuing it, for tests.
