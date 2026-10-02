# Provenance, attribution, and reuse

Human Touch is an independently organized editing system with original workflow, prioritization, caveats, synthetic eval cases, graders, and autoresearch. It was informed by the projects and criticism below. Attribution records that influence; it does not imply endorsement.

## Upstream skill inspirations

The pattern catalog adapts ideas from two MIT-licensed projects:

- [no-ai-slop](https://github.com/petergyang/no-ai-slop) by **Peter Yang**, reviewed at revision [`f30446e`](https://github.com/petergyang/no-ai-slop/tree/f30446efdfe6972c8870b244d3ba1eb7bb41dc12).
- [humanizer](https://github.com/blader/humanizer) by **Siqi Chen**, reviewed at revision [`523374d`](https://github.com/blader/humanizer/tree/523374dee72d67c7b2b5f858ea0094ffda49c3ac).

The two sources overlap but make different editorial choices. Human Touch resolves those choices through its own priority order, false-positive safeguards, factual-fidelity gate, output modes, and independently measured behavior.

## How Human Touch differs

Human Touch is not a renamed copy of either upstream skill. Its canonical rules add:

- a conflict order that puts the user's purpose, factual fidelity, audience, demonstrated voice, and minimum effective change ahead of pattern cleanup;
- edit, audit, file, and embedded output contracts;
- a no-authorship policy and contextual false-positive guard;
- source-to-revision fidelity checks that treat invented or missing protected facts as critical;
- original synthetic cases spanning personal, technical, legal, academic, marketing, file-edit, fiction, and negative-control work; and
- deterministic grading combined with a structured model rubric and efficiency telemetry.

The repository's autoresearch loop ran 12 committed skill-only experiments. Its retained change strengthened the rule against replacing removed language with a plausible new claim. The tracked development record contains the command, scores, discarded hypotheses, and run-to-run variance. These are engineering measurements, not proof that every model run will behave identically.

## Research inspirations

These sources informed eval dimensions and adversarial cases. Human Touch does not reproduce their prose, examples, or claimed detector:

- Thomas Cox, [“How to tell if writing is AI”](https://huntingthemuse.net/library/how-to-tell-if-writing-is-ai), *Hunting the Muse*.
- Gradient, [“Detecting AI text is easy, actually”](https://medium.com/@gradiento/detecting-ai-text-is-easy-actually-ad18663857fa), *Medium*.
- WikiProject AI Cleanup, [“Signs of AI writing”](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing), *Wikipedia*. Its warning that stylistic signs are descriptive rather than proof supports this skill's false-positive policy.
- [“How to spot AI writing”](https://www.economist.com/culture/2026/07/30/how-to-spot-ai-writing), *The Economist*, supplied as inspiration. The article text was not available to the research process, so no rule is attributed to it.
- OpenAI, [“Testing Agent Skills Systematically with Evals”](https://developers.openai.com/blog/eval-skills), used for the evaluation method rather than the editorial rules.

All eval prompts and fixture texts in this repository are original synthetic eval material. They test outcomes such as factual fidelity, voice preservation, false-positive restraint, audit evidence, output contracts, explicit and implicit invocation scenarios, and efficiency. They are not copied benchmarks from the sources above.

The repository's `heldout` split is tracked validation, not a secret benchmark. Invocation labels exercise realistic prompts, but the current runner scores resulting behavior and does not independently prove skill invocation. Those limits should remain visible when reporting scores.

## MIT notices for adapted upstream material

### no-ai-slop

MIT License

Copyright (c) 2026 Peter Yang

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### humanizer

MIT License

Copyright (c) 2025 Siqi Chen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The MIT grants explicitly include use, modification, sublicensing, and sale, provided the copyright and permission notices remain with copies or substantial portions. A distributor still needs to choose terms for Human Touch's original material and should obtain legal advice for a commercial release.
