# Technical debt register

| ID | Item | Status | Rationale / exit condition |
| --- | --- | --- | --- |
| TD-UI-001 | Retained `AdBanner` component and AdSense constants | Deferred intentionally | Advertising is disabled by removing its mount and the AdSense bootstrap from `index.html`; retain the isolated component for a deliberate future monetization decision. Delete the component only if ads are permanently retired. |
| TD-UI-002 | Source maps are enabled for production builds | Open | `vite.config.ts` emits source maps; decide separately whether public deployment needs them. |
| TD-UI-003 | No scripting surface for automated tone control. The app has no URL parameters, no `postMessage` API and no global hook to set the profile, note, cents offset, sustain or A4, or to start and stop a tone | Open | Automated sessions have to drive the UI by pointer events and cannot set state from a URL or a message. Add a small documented surface, for example URL parameters (`profile`, `note`, `cents`, `sustain`, `play`) and a `window.postMessage` API (`play`, `stop`, `set`) that accepts an allow-list of origins. Exit condition: a script can select a profile, set a cents offset, play a sustained tone and stop it without touching the DOM, covered by a unit test. Found 2026-12-04 while recording demonstration screenshots of StroboPro with this generator. |
