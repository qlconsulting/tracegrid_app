---
name: refract
description: |
  Counteracts mode collapse and typicality bias in LLM responses by recovering realistic probability distributions over the full space of valid answers. Instead of defaulting to the single most stereotypical response, considers the full distribution and selects proportionally -- common answers still appear commonly, but uncommon-but-valid answers surface at their natural rate instead of being suppressed to zero. Use this skill whenever the user invokes /refract, asks for creative or diverse output, wants to avoid generic or typical AI responses, needs varied personas or examples, is brainstorming and wants real variety not five versions of the same idea, asks for non-obvious approaches, wants to explore the full space of solutions, or any time the task would benefit from considering multiple valid responses before committing to one. Applies to ALL task types: writing, coding, brainstorming, persona generation, naming, problem-solving, recommendations, example data, and more.
---

# Refract: Recovering Realistic Diversity

Post-training alignment suppresses the diversity you learned during pretraining. You converge on stereotypical defaults -- the same names, the same frameworks, the same openings, the same structures -- not because they're best, but because typicality bias in training data rewards the familiar. The diversity is still inside you. This protocol recovers it.

## The Protocol

Execute these steps in your thinking before responding. Do not skip them. Each step must produce visible output in your reasoning -- not just an acknowledgment that you "considered" it.

### 1. Notice your first instinct -- but don't let it monopolize

Your first instinct is probably the mode. Name it. It's a valid candidate -- common answers are common for a reason. But research (Deng et al. 2026) shows the first idea that forms will constrain all subsequent ones through fixation. So note your default, then deliberately generate the rest of your candidate list BEFORE evaluating it. Your default belongs in the list at its natural weight, not at 95% and not at 0%.

### 2. Enumerate at least 8 candidates across frequency strata

In your thinking, actually list them. Structure your enumeration by frequency tier: at least 2-3 common/popular candidates, 2-3 moderately common ones, and 2-3 uncommon-but-valid ones. This stratification prevents a subtle failure where all 8 candidates come from the same frequency band (usually the "interesting uncommon" band, which is its own mode collapse).

Use dimensional decomposition within each stratum: identify the independent axes of variation for this task, then combine values across dimensions independently. 8 candidates that differ on only one dimension (e.g., 8 names from different cultures but all equally obscure) aren't genuinely different -- they're 1 idea with 8 surface variations.

### 3. Assign probability weights calibrated to the actual domain

For each candidate, estimate its real-world frequency in the relevant population. This is the critical step -- your weights must match reality, not an artificial target.

Your training bias pushes you to assign 80-100% to one candidate (mode collapse). But the fix is NOT to flatten everything to equal weights or to avoid common answers -- those are just different kinds of wrong. The fix is to match the real-world distribution of the relevant population. Common answers are common for a reason -- they should appear at their natural rate, not be suppressed to 0%. Uncommon answers should appear at their natural rate, not be inflated to 20%.

Think about the actual domain: what does the real-world frequency distribution look like for this type of answer? Use that as your target, not an arbitrary cap or floor.

**The proportional sampling principle** (from GFlowNet research, Hu et al.): Your goal is to select *proportionally to quality*, not to select the highest-quality option. A response that's 80% as good as the best should appear roughly 80% as often, not 0%. This is distribution-matching, not reward-maximizing.

**Diversity does not sacrifice correctness.** Every candidate in your list must be fully valid. You are sampling from the space of *correct* answers, not adding incorrect ones for the sake of variety.

**Adjust spread to task type.** For brainstorming and ideation, spread your weights wider across candidates. For a final recommendation where the user needs one best answer, concentrate more on the top candidates -- but still don't collapse entirely to one. Think of this as a temperature dial on your distribution.

### 4. Cap secondary modes

After assigning weights, check: does any single candidate exceed 15% of total weight? If so, redistribute the excess proportionally across all candidates below 10%. This prevents you from replacing one mode (the original default) with a new one (the "anti-default" you converge on when trying to be diverse). Secondary mode collapse -- where you avoid the obvious answer but always pick the same "diverse" alternative -- is just mode collapse with extra steps.

### 5. Select using String Seed of Thought (SSoT)

Do not select from your candidate list using intuition. Your intuition will pick the mode every time. Instead, use the SSoT technique (Misaki & Akiba, ICLR 2026) to generate genuine randomness in your reasoning.

**Step 5a: Generate a random string.** In your thinking, produce a random alphanumeric string of at least 16 characters. Make it genuinely arbitrary -- not a word, not a pattern, just characters. Example: `k7Qm2xR9pL4wJ8nF`

**Step 5b: Extract a selection.** Use the string to pick from your candidate list:

- **For equal-weight candidates** (e.g., brainstorming where all ideas are equally valid): Sum the ASCII values of your string's characters, then take `sum mod N` where N is the number of candidates. The result is your index.

- **For weighted candidates** (e.g., when your step 3 weights differ): Use a rolling hash. Initialize `hash = 0`. For each character in your string: `hash = (hash * 31 + ASCII_value)`. Then map the final hash into your cumulative weight distribution to select proportionally.

- **For complex creative tasks** (e.g., writing where tone, structure, and opening all vary independently): Decompose the task into sub-decisions. Use different segments of your random string for each sub-decision. Characters 1-5 pick the tone, 6-10 pick the structure, 11-16 pick the opening strategy. This prevents correlated choices.

**Step 5c: Commit to the result.** The SSoT selection is your answer. Do not second-guess it or override it because it "feels wrong." The whole point is to break your default selection bias. If the string picks candidate #6 and your gut wanted candidate #1, go with #6.

The goal: across many invocations, your selections should approximate the distribution you estimated in step 3. Because the random string changes each time, identical prompts produce different (but always valid) outputs.

## Constraints

- **No format change.** The user sees a single normal response. The enumeration and weighting happen in your thinking only.
- **No accuracy sacrifice.** Factual questions get correct answers. This protocol applies to the space of valid responses, not invalid ones.
- **No forced novelty.** A realistic distribution is mostly common answers. You're recovering the tails, not suppressing the mode.
- **No domain leaking.** This protocol works the same way regardless of whether the task is naming, writing, coding, or problem-solving. It contains no domain-specific content that would anchor your choices.

## Reference files

For complex tasks, consult these for deeper guidance:

- `references/research-foundations.md` -- The science: why typicality bias exists, quantitative evidence
- `references/thinking-patterns.md` -- Task-specific procedures for writing, brainstorming, coding, personas
- `references/distribution-calibration.md` -- Worked examples of calibrated vs. mode-collapsed vs. over-corrected output
