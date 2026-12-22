import { expect, test, type Page } from '@playwright/test';

// Grand-mode e2e (M4-3/D19): behavior-focused — engine toggle + a tuning-
// practice round in Grand. Runs against the PROD build via the preview
// server (see playwright.config.ts). No audible assertions; the Grand
// payload really loads (wasm + worklet + model) and grandState reaches
// ready. Readiness is asserted on the select VALUE + the loading label
// + Grand-only keyboard state — NOT on the option text alone, which is
// identical in the loading, ready, and (deliberately retained) error
// states (Codex M4 HIGH 4).

async function initSynthWithGesture(page: Page) {
  // Neutral first gesture: press a key. (Do NOT click "Tuning Practice" —
  // that STARTS THE GAME, which poisoned the first cut of the practice spec:
  // Codex M4 HIGH 3.)
  await page.locator('[data-midi="60"]').click();
}

async function enterReadyGrand(page: Page) {
  const picker = page.getByTestId('profile-picker');
  await picker.selectOption('grand');
  // Value stays 'grand' only while the engine is actually entered; the
  // store reverts the value on load failure (retry contract keeps the
  // option visible, so the option text alone proves nothing).
  await expect(picker).toHaveValue('grand', { timeout: 45_000 });
  await expect(picker).not.toContainText('loading');
  // Grand-only keyboard state: sub-A0 keys (below A0) are disabled.
  await expect(page.locator('[data-midi="9"]')).toBeDisabled();
  // No error banner.
  await expect(page.getByText(/couldn't load|failed to load|load failed/i)).toHaveCount(0);
  return picker;
}

test('engine toggle: Synth → Grand → Synth', async ({ page }) => {
  await page.goto('');
  const picker = page.getByTestId('profile-picker');
  await expect(picker).toBeVisible();

  await initSynthWithGesture(page);
  await enterReadyGrand(page);

  // Back to Synth: sub-A0 keys re-enable.
  await picker.selectOption('upright');
  await expect(picker).toHaveValue('upright');
  await expect(page.locator('[data-midi="9"]')).toBeEnabled();
});

test('probe fallback: SIMD-less browsers see NO Grand option (D18)', async ({ page }) => {
  // Force the probe false before app code runs (planning-gate finding 2 —
  // headless Chromium would pass the real probe).
  await page.addInitScript(() => {
    Object.defineProperty(WebAssembly, 'validate', { value: () => false });
  });
  await page.goto('');
  const picker = page.getByTestId('profile-picker');
  await expect(picker).toBeVisible();
  const values = await picker.locator('option').evaluateAll((opts) =>
    opts.map((o) => (o as HTMLOptionElement).value),
  );
  expect(values).not.toContain('grand');
});

test('tuning practice round runs in Grand (M2 contract)', async ({ page }) => {
  await page.goto('');
  await initSynthWithGesture(page);
  await enterReadyGrand(page);

  // Game starts exactly once, while in Grand (allowed since M2).
  await page.getByRole('button', { name: /Tuning Practice$/ }).click();
  const commit = page.getByRole('button', { name: 'Commit' });
  await expect(commit).toBeVisible();

  // Commit needs a selected key: select a playable (Grand-range) key first.
  await page.locator('[data-midi="69"]').click();
  await expect(commit).toBeEnabled();
  await commit.click();
  await expect(page.getByText(/\/\d+ committed/)).toContainText('1/');

  const reveal = page.getByRole('button', { name: 'Reveal Results' });
  await expect(reveal).toBeEnabled();
  await reveal.click();
  // Revealed = scoring UI appears (behavior-focused).
  await expect(page.getByText(/grade|Result|Score/i).first()).toBeVisible();
});
