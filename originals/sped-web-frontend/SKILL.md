---
name: sped-web-frontend
description: Accessible, fast web interfaces with HTML, CSS, TypeScript, and React. Use when building or reviewing pages, components, forms, layout, or client-side state.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# Web Frontend

Reuse the project's components, design tokens, styling method, and data-fetching library before adding anything new.

## Markup & Accessibility
- Use the native element first: `button` for actions, `a` for navigation, `label` for every input. ARIA only fills gaps.
- Everything works by keyboard, with visible focus. Dialogs trap focus and return it on close.
- Do not convey meaning by color alone. Keep WCAG AA contrast and respect `prefers-reduced-motion`.

## CSS
- Start from the smallest viewport. Use Grid for page layout, Flexbox for rows, and container queries for reusable components.
- Take values from tokens or custom properties, not one-off numbers.
- Design for real content: long words, zero items, hundreds of items, and translated text.

## React & TypeScript
- Type props explicitly. Model state as a union (`idle | loading | error | success`), not several booleans.
- Compute derived values during render. Use effects only to synchronize with something external, and clean them up.
- Keep state as local as possible. Server data belongs in the project's data library, not in a global store.
- Use stable IDs as keys, not the array index, when items can move.
- Memoize after measuring, not by default.

## Security & Performance
- Never insert unsanitized HTML. Never ship secrets in client code: every build-time public variable is visible to users.
- Set image dimensions, load below-the-fold media lazily, and split large routes. Check the bundle cost of each new dependency.

## Verify
- Cover the loading, empty, error, and success states of every view that fetches data.
- Run type check, lint, and tests. Prefer tests that query by role and label.
- Check in a real browser at narrow and wide widths, with the keyboard only, and with a clean console.
