import { expect, test, type Page } from '@playwright/test';

// Offline-Grand e2e (M4-4/D12): prime the runtime cache online → reload
// offline → Grand activates from cache. Two paths:
// 1. SETTLED first activation (SW already controls the page).
// 2. FIRST-activation race (Codex M3 re-review MED 7): Grand activated
//    immediately on a fresh load, before registerSW's window-load handler
//    has registered/activated the SW — the very first payload fetch may
//    bypass the CacheFirst routes. The cache must still end up primed
//    enough for a later offline activation, or this spec documents the
//    race failing (M4 decision point).

async function activateGrand(page: Page) {
  const picker = page.getByTestId('profile-picker');
  await picker.selectOption('grand');
  await expect(picker).toContainText('Grand (Model Sim)', { timeout: 45_000 });
}

async function primeAndReloadOffline(page: Page, context: import('@playwright/test').BrowserContext) {
  await page.goto('');
  await page.getByRole('button', { name: /Tuning Practice$/ }).click(); // gesture → synth init
  await activateGrand(page); // prime runtime cache

  await context.setOffline(true);
  await page.reload({ waitUntil: 'load' });

  const picker = page.getByTestId('profile-picker');
  await expect(picker).toBeVisible();
  // Fresh offline load always starts in Synth (engine choice is in-memory).
  await expect(page.getByRole('button', { name: /Tuning Practice$/ })).toBeVisible();
  // Re-entering Grand must work from the runtime cache.
  await page.getByRole('button', { name: /Tuning Practice$/ }).click();
  await activateGrand(page);
  return picker;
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

test('offline Grand after a FIRST-activation race (fresh context, no SW wait)', async ({ page }) => {
  // No SW wait on purpose: Grand activates while registration is still in
  // flight. If this spec fails offline, the D12 guarantee has a hole and
  // M4-4 must add explicit cache priming under SW control.
  await primeAndReloadOffline(page, page.context());
});
