import { expect, test, type Page } from '@playwright/test';

// TD-UI-060 (Codex M4 MED 5): DETERMINISTIC SW first-activation race.
//
// grand-offline.spec.ts proves the runtime cache ends up primed, but not
// what happens when SW registration lands AFTER the user has already picked
// Grand. This spec makes that ordering deterministic: registerSW.js is
// served REPLACED so the registration only happens when the test releases
// it — after Grand is picked and the engine is waiting to fetch its payload.
//
// The app-side contract under test (grandEngine.waitForServiceWorkerControl):
// the payload fetches stay deferred until the late SW (skipWaiting +
// clientsClaim) claims the page, so the FIRST activation itself primes the
// runtime caches. Offline re-entry must then work.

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

type LateSWWindow = Window & { __registerLateSW: () => Promise<unknown> };

test('offline Grand when SW registration lands after Grand is picked', async ({ page }) => {
  await page.route('**/registerSW.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.__registerLateSW = () => navigator.serviceWorker.register(new URL('sw.js', document.baseURI).href, { scope: new URL('', document.baseURI).href });`,
    }),
  );

  await page.goto('');
  const picker = page.getByTestId('profile-picker');
  await expect(picker).toBeVisible();
  await tapKey(page);

  await picker.selectOption('grand');
  // Grand load intent is visible while the engine defers its payload fetches
  // until the page is under SW control (no fetch may race past here).
  await expect(picker).toContainText('loading');
  // Release registration: the late SW installs, claims this page
  // (skipWaiting + clientsClaim → controllerchange) and unblocks the load.
  await page.evaluate(() => (window as LateSWWindow).__registerLateSW());
  await expect(picker).toHaveValue('grand', { timeout: 45_000 });
  await expect(picker).not.toContainText('loading');

  // Offline reload: fresh load starts in Synth, re-entering Grand must work
  // from the runtime cache primed by the raced first activation.
  await page.context().setOffline(true);
  await page.reload({ waitUntil: 'load' });
  await expect(picker).toBeVisible();
  await expect(picker).not.toHaveValue('grand');
  await tapKey(page);
  await enterReadyGrand(page);
});
