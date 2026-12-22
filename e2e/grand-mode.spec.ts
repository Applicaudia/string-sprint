import { expect, test, type Page } from '@playwright/test';

// Grand-mode e2e (M4-3/D19): behavior-focused — engine toggle + a tuning-
// practice round in both engines. Runs against the PROD build via the
// preview server (see playwright.config.ts). No audible assertions; the
// Grand payload really loads (wasm + worklet + model) and grandState
// reaches ready.

async function initSynthWithGesture(page: Page) {
  // First user gesture initializes the audio engine (App's init-on-gesture).
  await page.getByRole('button', { name: /Tuning Practice$/ }).click();
  await page.keyboard.press('Escape'); // close help if it opened
  // (The click itself was the gesture; any key click would also do.)
}

test('engine toggle: Synth → Grand → Synth', async ({ page }) => {
  await page.goto('');
  const picker = page.getByTestId('profile-picker');
  await expect(picker).toBeVisible();

  await initSynthWithGesture(page);

  // Grand option present in a capable browser (M4 gate lift).
  await picker.selectOption('grand');
  // Payload loads: the picker label leaves "(loading…)" when ready.
  await expect(picker).toContainText('Grand (Model Sim)', { timeout: 30_000 });

  // Grand mode is really active: sub-A0 keys (MIDI 9..20, below A0) are
  // disabled (M1 D3); 45 would be a normal A2 key.
  const subA0 = page.locator('[data-midi="9"]');
  await expect(subA0).toBeDisabled();

  // Back to Synth.
  await picker.selectOption('upright');
  await expect(subA0).toBeEnabled();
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
  const picker = page.getByTestId('profile-picker');
  await initSynthWithGesture(page);
  await picker.selectOption('grand');
  await expect(picker).toContainText('Grand (Model Sim)', { timeout: 30_000 });

  // Game starts even in Grand (allowed since M2).
  const practice = page.getByRole('button', { name: /Tuning Practice$/ });
  await practice.click();

  const commit = page.getByRole('button', { name: 'Commit' });
  await expect(commit).toBeVisible();
  await commit.click();
  await expect(page.getByText(/\/\d+ committed/)).toContainText('1/');

  const reveal = page.getByRole('button', { name: 'Reveal Results' });
  await expect(reveal).toBeEnabled();
  await reveal.click();
  // Revealed = game bar leaves; results panel appears (behavior: scoring UI).
  await expect(page.getByText(/grade|Result|Score/i).first()).toBeVisible();
});
