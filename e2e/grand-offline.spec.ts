import { expect, test, type Page } from '@playwright/test';

// Offline-Grand e2e (M4-4/D12): prime the runtime cache online → reload
// offline → Grand activates from cache. Two paths:
// 1. SETTLED first activation (SW already controls the page).
// 2. NO-SW-WAIT variant: Grand activated immediately on a fresh load.
//    NOTE (Codex M4 MED 5): this does NOT prove the first fetch actually
//    raced SW control — registration may well have finished during
//    navigation+gesture. It proves the cache ends up primed without any
//    explicit SW wait, which is the user-visible guarantee; a
//    deterministic race (delayed SW registration) is post-epic hardening.
// Readiness is asserted on the select VALUE + loading label + Grand-only
// keyboard state + absence of an error banner (Codex M4 HIGH 4 — the
// option text alone is identical in loading/ready/error states).

async function tapKey(page: Page) {
  // Neutral first gesture (audio init) — never "Tuning Practice" (that
  // STARTS the game; Codex M4 HIGH 3).
  await page.locator('[data-midi="60"]').click();
}

async function enterReadyGrand(page: Page) {
  const picker = page.getByTestId('profile-picker');
  await picker.selectOption('grand');
  // Value stays 'grand' only while the engine is actually entered — a load
  // failure reverts it to a synth profile (option text alone proves nothing).
  await expect(picker).toHaveValue('grand', { timeout: 45_000 });
  await expect(picker).not.toContainText('loading');
  await expect(page.locator('[data-midi="9"]')).toBeDisabled();
  await expect(page.getByText(/couldn't load|failed to load|load failed/i)).toHaveCount(0);
}

async function primeAndReloadOffline(page: Page, context: import('@playwright/test').BrowserContext) {
  await page.goto('');
  await tapKey(page);
  await enterReadyGrand(page); // prime runtime cache

  await context.setOffline(true);
  await page.reload({ waitUntil: 'load' });

  const picker = page.getByTestId('profile-picker');
  await expect(picker).toBeVisible();
  // Fresh offline load always starts in Synth (engine choice is in-memory).
  await expect(picker).not.toHaveValue('grand');
  await tapKey(page);
  // Re-entering Grand must work from the runtime cache.
  await enterReadyGrand(page);
}

test('offline Grand after a SETTLED first activation', async ({ page }) => {
  await page.goto('');
  await expect(page.getByTestId('profile-picker')).toBeVisible();
  // Give the SW (registered on window load) time to register + activate.
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, {
    timeout: 30_000,
  });
  await primeAndReloadOffline(page, page.context());
});

test('offline Grand without any SW wait (cache primed by an immediate activation)', async ({ page }) => {
  await primeAndReloadOffline(page, page.context());
});
