---
name: sped-web-extensions
description: Manifest V3 browser extensions for Chrome, Edge, and Firefox. Use when building or reviewing an extension manifest, service worker, content script, popup, permissions, or store submission.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# Browser Extensions (Manifest V3)

First decide which context owns each job: **service worker** (events, privileged APIs), **content script** (page DOM), **popup/options/side panel** (UI), **offscreen document** (DOM APIs without a visible page; Chromium only).

## Service Worker
- It stops when idle. Keep state in `chrome.storage`, never in globals.
- Register every event listener synchronously at the top level, or events that wake the worker are lost.
- Use `chrome.alarms`, not long `setTimeout` or `setInterval` timers.

## Messaging
- Treat every message from a content script as untrusted. Check `sender` and validate the payload before calling a privileged API.
- For async replies, `return true` from the `onMessage` listener. This is the form that works in every Chrome version.
- After an extension update, old content scripts lose their connection. Handle "Extension context invalidated".

## Content Scripts
- Keep them small and framework-free. Isolate injected UI in a Shadow DOM.
- Select by stable attributes or roles, not generated class names. Use a `MutationObserver` with a narrow target for dynamic pages.
- Insert page data with `textContent`, never `innerHTML`.

## Permissions & Policy
- Ask for the minimum. Prefer `activeTab` plus `scripting` to broad host permissions, and `optional_permissions` requested on a user gesture.
- New permissions can disable the extension until users accept again. Flag that before adding one.
- No remotely hosted code and no `eval`. Bundle everything.
- `storage.sync` is small and `storage.local` is not encrypted. Never store secrets in either.

## Cross-Browser
Check API support before use. Firefox uses `background.scripts` rather than a service worker, and needs `browser_specific_settings.gecko.id` for signing.

## Verify
Load the unpacked extension; stop the service worker and repeat the flow; reload the extension with a tab open; test on a page with a strict CSP; confirm that the errors page is empty.
