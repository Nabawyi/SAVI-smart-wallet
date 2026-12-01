import { expect, test } from '@playwright/test';
import ar from '../src/locales/ar.json' with { type: 'json' };
import en from '../src/locales/en.json' with { type: 'json' };
import worker from '../worker/src/index';
import { cardUrl, qrEnvironment, walletLookup } from '../src/config/qr';

function translationKeys(value: Record<string, unknown>, parent = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => {
    const path = parent ? `${parent}.${key}` : key;
    return typeof entry === 'string' ? [path] : translationKeys(entry as Record<string, unknown>, path);
  });
}

test('English and Arabic contain the same translations', () => {
  expect(translationKeys(ar).sort()).toEqual(translationKeys(en).sort());
});

test('QR links are limited to the approved development, loopback, and verified production origins', () => {
  const dev = 'https://savi-dev.savi-smart-platform.workers.dev';
  const local = 'http://127.0.0.1:8787';
  const future = 'https://id.mysavi.net';
  const id = 'AAAAAAAAAAAAAAAAAAAAAA';
  expect(cardUrl(id, qrEnvironment(dev, { MODE: 'savi-dev' }))).toBe(`${dev}/c/${id}`);
  expect(cardUrl(id, qrEnvironment(local, { MODE: 'development' }))).toBe(`${local}/c/${id}`);
  expect(cardUrl(id, qrEnvironment(future, { MODE: 'production' }))).toBeNull();
  expect(cardUrl(id, qrEnvironment(future, { MODE: 'production', VITE_QR_PRODUCTION_VERIFIED: 'true' }))).toBe(`${future}/c/${id}`);
  expect(cardUrl(id, qrEnvironment('https://example.test', { MODE: 'savi-dev' }))).toBeNull();
  expect(cardUrl(id, qrEnvironment(dev, { MODE: 'savi-dev', VITE_QR_DEVELOPMENT_BASE_URL: future }))).toBeNull();
  expect(walletLookup(`${dev}/c/${id}`)).toBe(id);
  expect(walletLookup(`https://id.mysavi.net.example.test/c/${id}`)).toBeNull();
  expect(walletLookup(`https://id.mysavi.net@evil.example/c/${id}`)).toBeNull();
});

test('homepage navigation, image and FAQ work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Elegance Meets Intelligence');
  const photo = page.getByRole('img', { name: en.home.photoAlt });
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('link', { name: en.home.activate, exact: true }).click();
  await expect(page).toHaveURL(/#activation$/);
  await page.getByText(en.home.faqQrQuestion, { exact: true }).click();
  await expect(page.getByText(en.home.faqQrAnswer, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: en.common.store })).toHaveAttribute('href', 'https://mysavi.net');
  expect(errors).toEqual([]);
});

test.describe('first visit in Arabic', () => {
  test.use({ locale: 'ar-EG' });

  test('detects Arabic and persists a switch to English', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(ar.home.heroLineTwo);
    await page.getByRole('combobox', { name: ar.common.language }).selectOption('en');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});

test('activation demo preserves its destination across the account layouts', async ({ page }) => {
  await page.goto('/c/demo-welcome');
  await expect(page.getByText(en.common.demoCard)).toBeVisible();
  await page.getByRole('link', { name: en.card.continueActivation }).click();
  await expect(page.getByLabel(en.card.pinLabel)).toBeDisabled();
  await page.getByRole('link', { name: en.card.signInToActivate }).click();
  await expect(page.getByLabel(en.auth.password)).toBeDisabled();
  await page.getByRole('link', { name: en.auth.register }).click();
  await expect(page.getByText(en.auth.activationNotice)).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: en.common.signIn }).click();
  await page.getByRole('link', { name: en.auth.forgot }).click();
  await expect(page.getByRole('button', { name: en.auth.sendReset })).toBeDisabled();
  await page.getByRole('link', { name: en.auth.backActivation }).click();
  await expect(page).toHaveURL(/\/activate\/demo-welcome$/);
});

test('the account route sends signed-out visitors to sign-in', async ({ page }) => {
  await page.goto('/dashboard?next=https://example.test');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(en.auth.previewNotice)).toBeVisible();
});

test('the admin route preserves a safe sign-in destination', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/login\?next=%2Fadmin$/);
});

test('recovery and disabled layouts omit personal details', async ({ page }) => {
  await page.goto('/c/demo-personal');
  await expect(page.getByText(en.card.demoRole)).toBeVisible();
  await expect(page.getByText('lina@example.com')).toBeVisible();
  await page.getByRole('link', { name: en.card.found }).click();
  await expect(page).toHaveURL(/\/c\/demo-personal\?view=recovery$/);
  await expect(page.getByText(en.card.demoRole)).toHaveCount(0);
  await page.getByRole('link', { name: en.card.backToPersonal }).click();
  await expect(page.getByText(en.card.demoName)).toBeVisible();

  await page.goto('/c/demo-lost');
  await expect(page.getByText(en.card.demoName)).toHaveCount(0);
  await expect(page.getByText('lina@example.com')).toHaveCount(0);
  await expect(page.getByRole('button', { name: en.card.contactOwner })).toBeDisabled();
  await expect(page.getByRole('button', { name: en.card.whatsappOwner })).toBeDisabled();
  await expect(page.getByRole('button', { name: en.card.shareLocation })).toBeDisabled();
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex, nofollow');

  await page.goto('/c/demo-disabled');
  await expect(page.getByRole('heading', { name: en.card.disabledTitle })).toBeVisible();
  await expect(page.getByText(en.card.recoveryName, { exact: true })).toHaveCount(0);
  await page.goto('/c/unknown');
  await expect(page.getByRole('heading', { name: en.card.invalidTitle })).toBeVisible();
});

test('all public layouts fit a 320px viewport in English and Arabic', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  const routes = [
    '/', '/login', '/register', '/forgot-password', '/activate/demo-welcome',
    '/c/demo-welcome', '/c/demo-personal', '/c/demo-personal?view=recovery', '/c/demo-lost',
    '/c/demo-disabled', '/c/unknown', '/privacy', '/terms', '/support', '/missing',
  ];

  for (const language of ['en', 'ar']) {
    await page.getByRole('combobox').selectOption(language);
    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const overflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflows, `${language} ${route}`).toBe(false);
    }
  }
});

test('the Worker scaffold returns a JSON 404 with caching disabled', async () => {
  const response = await worker.fetch(new Request('http://localhost/api/missing'));

  expect(response.status).toBe(404);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  await expect(response.json()).resolves.toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
});
