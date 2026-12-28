---
name: sped-product
description: Product decisions: problem framing, scope, prioritization, success metrics, UX flow, and launch copy. Use when shaping a feature, cutting an MVP, ordering a roadmap, or writing pricing, store, or landing page text.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# Product

Read the project's PROJECT document and, if it exists, MARKET first. If the task needs market facts and there is no MARKET document, suggest `sped init --market`. If a section you need is unanswered, ask, then record the answer there. Never invent users, numbers, testimonials, or competitor claims.

## Shape a Feature
1. **Problem**: who has it, how often, and what they do today. If there is no evidence, call it a hypothesis.
2. **Outcome**: one success metric with a baseline and a target, plus one metric that must not get worse.
3. **Smallest test**: the least that proves or kills the idea. Say what is out of scope.
4. **Challenge**: state the strongest reason not to build it, and the cheaper alternative.

The result goes in the SPEC: context, use cases, `[BR-xx]` rules, and acceptance criteria. Do not write a separate PRD.

## Prioritize
- Order by value, confidence, and effort. Use RICE `(Reach × Impact × Confidence) / Effort` only when the inputs are real; otherwise compare directly and show the assumptions.
- Must / Should / Could / Won't. If everything is a Must, the scope is not decided.

## Review a Flow
- What is the user trying to do here, and what can be removed?
- Does each action give feedback? Can mistakes be undone?
- Check first use, empty, error, slow connection, small screen, and keyboard.
- Clear words beat clever ones. A button says what happens.

## Write Public Copy
- Follow the tone, ideal customer, and words to avoid in the market document.
- Lead with the user's outcome, show it, then make one call to action.
- Every claim needs a source the user can produce. Mark missing proof as `[needs proof]`.
- Avoid dark patterns: fake urgency, hidden costs, or a hard cancellation.
- For an objection, compare with the cost of not solving the problem. Do not promise what the product lacks.

Flag legal, privacy, or tax questions for a professional.
