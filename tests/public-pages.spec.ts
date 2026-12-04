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
  await page.goto('/admin/activation');
  await expect(page).toHaveURL(/login\?next=%2Fadmin%2Factivation$/);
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

test('Phase 7 renders anonymous public modes, safe contact links, and updated states at the same QR address', async ({ page }) => {
  const id = 'AAAAAAAAAAAAAAAAAAAAAA';
  const personal = '<img src=x onerror=alert(1)>';
  let data: object | null = { state: 'activated', mode: 'personal', profile: {
    fullName: 'Fictional visitor fixture', bio: personal, phone: '+12025550100', whatsapp: '+12025550101',
    publicEmail: 'public-fixture@example.test', website: 'https://example.test/profile',
    socialLinks: [
      { platform: 'instagram', label: 'Fixture social', url: 'https://www.instagram.com/fixture' },
      { platform: 'custom', label: 'Rejected unsafe entry', url: 'javascript:alert(1)' },
    ],
  } };
  await page.route('**/api/cards/' + id, async (route) => {
    expect(route.request().headers().authorization).toBeUndefined();
    await route.fulfill(data ? { headers: { 'Cache-Control': 'no-store' }, json: { success: true, data } }
      : { status: 404, json: { success: false, error: { code: 'NOT_FOUND' } } });
  });
  await page.setViewportSize({ width: 320, height: 720 });
  const main = page.getByRole('main');
  await page.goto('/c/' + id);
  await expect(page.getByRole('link', { name: en.common.signIn })).toHaveCount(0);
  await expect(main.getByRole('heading', { level: 1, name: 'Fictional visitor fixture' })).toBeVisible();
  await expect(main.getByText(personal, { exact: true })).toBeVisible();
  expect(await main.locator('img').count()).toBe(0);
  await expect(main.getByRole('link', { name: en.dashboard.call })).toHaveAttribute('href', 'tel:+12025550100');
  await expect(main.getByRole('link', { name: en.dashboard.message })).toHaveAttribute('href', 'https://wa.me/12025550101');
  await expect(main.getByRole('link', { name: en.dashboard.emailAction })).toHaveAttribute('href', 'mailto:public-fixture@example.test');
  await expect(main.getByRole('link', { name: en.dashboard.fields.website })).toHaveAttribute('href', 'https://example.test/profile');
  await expect(main.getByRole('link', { name: 'Fixture social' })).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(main.getByText('Rejected unsafe entry')).toHaveCount(0);
  await expect(main.getByRole('button', { name: en.card.shareLocation })).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');

  data = { state: 'activated', mode: 'lost', profile: { recoveryPhone: '+12025550102', recoveryWhatsapp: '+12025550103', rewardMessage: 'Fictional reward' } };
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(main.getByRole('heading', { name: en.publicModes.foundHeading })).toBeVisible();
  await expect(main.getByText(personal, { exact: true })).toHaveCount(0);
  await expect(main.getByText(en.publicModes.rewardNotice)).toBeVisible();
  const chat = main.getByRole('link', { name: en.dashboard.message, exact: true });
  const url = new URL((await chat.getAttribute('href'))!);
  expect(url.pathname).toBe('/12025550103');
  expect(url.searchParams.get('text')).toBe(en.publicModes.whatsappMessage);
  await expect(main.getByRole('link', { name: en.dashboard.call })).toHaveAttribute('href', 'tel:+12025550102');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('combobox', { name: en.common.language }).selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(main.getByRole('heading', { name: ar.publicModes.foundHeading })).toBeVisible();
  expect(new URL((await main.getByRole('link', { name: ar.dashboard.message, exact: true }).getAttribute('href'))!).searchParams.get('text')).toBe(ar.publicModes.whatsappMessage);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const width of [375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  data = { state: 'activated', mode: 'lost' };
  await page.reload();
  await expect(main.getByText(ar.publicModes.recoveryFallback)).toBeVisible();
  await expect(main.getByRole('button', { name: ar.card.shareLocation })).toHaveCount(0);
  await expect(main.getByText('Fictional reward')).toHaveCount(0);
  data = { state: 'activated' };
  await page.reload();
  await expect(main.getByText(ar.publicModes.personalFallback)).toBeVisible();
  data = { state: 'disabled' };
  await page.reload();
  await expect(main.getByRole('heading', { name: ar.card.disabledTitle })).toBeVisible();
  await expect(main.getByRole('link', { name: ar.dashboard.call })).toHaveCount(0);
  data = { state: 'unactivated' };
  await page.reload();
  await expect(main.getByRole('heading', { name: ar.card.welcomeTitle })).toBeVisible();
  data = null;
  await page.reload();
  await expect(main.getByRole('heading', { name: ar.card.invalidTitle })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/c/' + id);
});

test('Phase 7 asks once for a location and keeps the draft local until the visitor opens WhatsApp', async ({ page, context }) => {
  const id = 'AAAAAAAAAAAAAAAAAAAAAA';
  await context.setGeolocation({ latitude: 12.34567, longitude: -23.45678 });
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => {
    const getOnce = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
    navigator.geolocation.getCurrentPosition = (...args) => {
      const storage = document.documentElement.dataset;
      storage.geoOnce = String(Number(storage.geoOnce ?? '0') + 1);
      getOnce(...args);
    };
    navigator.geolocation.watchPosition = () => {
      document.documentElement.dataset.geoWatch = 'true';
      return 1;
    };
  });
  await page.route('**/api/cards/' + id, (route) => route.fulfill({ json: { success: true, data: {
    state: 'activated', mode: 'lost', profile: { recoveryPhone: '+12025550102', recoveryWhatsapp: '+12025550103' },
  } } }));
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url() + (request.postData() ?? '')));
  await page.goto('/c/' + id);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: en.card.shareLocation }).click();
  await expect(main.getByText(en.publicModes.locationConsent)).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-geo-once');
  await main.getByRole('button', { name: en.publicModes.useLocation }).click();
  const review = main.getByRole('link', { name: en.publicModes.openWhatsapp });
  const map = 'https://www.google.com/maps?q=12.34567,-23.45678';
  await expect(main.getByText(map, { exact: false })).toBeVisible();
  const draft = new URL((await review.getAttribute('href'))!);
  expect(draft.origin).toBe('https://wa.me');
  expect(draft.pathname).toBe('/12025550103');
  expect(draft.searchParams.get('text')).toBe(en.publicModes.locationMessage + '\n\n' + map);
  await expect(review).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.locator('html')).toHaveAttribute('data-geo-once', '1');
  await expect(page.locator('html')).not.toHaveAttribute('data-geo-watch');
  expect(requests.some((url) => /12\.34567|23\.45678|^https:\/\/wa\.me/.test(url))).toBe(false);
  expect(await page.evaluate(() => JSON.stringify({ localStorage, sessionStorage }))).not.toMatch(/12\.34567|23\.45678/);
  await main.getByRole('button', { name: en.publicModes.cancelLocation }).click();
  await expect(review).toHaveCount(0);
  await expect(main.getByRole('button', { name: en.card.shareLocation })).toBeFocused();
  await page.reload();
  await expect(main.getByRole('button', { name: en.card.shareLocation })).toBeVisible();
  await expect(review).toHaveCount(0);
});

test('Phase 7 preserves manual recovery when geolocation fails or WhatsApp is unavailable', async ({ page }) => {
  const id = 'AAAAAAAAAAAAAAAAAAAAAA';
  let whatsapp: string | undefined = '+12025550103';
  await page.route('**/api/cards/' + id, (route) => route.fulfill({ json: { success: true, data: {
    state: 'activated', mode: 'lost', profile: { recoveryPhone: '+12025550102', recoveryWhatsapp: whatsapp },
  } } }));
  await page.goto('/c/' + id);
  const main = page.getByRole('main');
  for (const [variant, feedback] of [
    ['1', en.publicModes.locationDenied], ['2', en.publicModes.locationUnavailable], ['3', en.publicModes.locationTimeout],
    ['bad', en.publicModes.locationUnavailable], ['unsupported', en.publicModes.locationUnsupported], ['insecure', en.publicModes.locationInsecure],
  ] as const) {
    await page.evaluate((kind) => {
      Object.defineProperty(window, 'isSecureContext', { configurable: true, value: kind !== 'insecure' });
      Object.defineProperty(navigator, 'geolocation', { configurable: true, value: kind === 'unsupported' ? undefined : {
        getCurrentPosition: (success: PositionCallback, failure: PositionErrorCallback) => {
          if (kind === 'bad') success({ coords: { latitude: 91, longitude: Infinity } } as GeolocationPosition);
          else failure({ code: Number(kind) } as GeolocationPositionError);
        },
      } });
    }, variant);
    await main.getByRole('button', { name: en.card.shareLocation }).click();
    await main.getByRole('button', { name: en.publicModes.useLocation }).click();
    await expect(main.getByRole('alert')).toHaveText(feedback);
    await expect(main.getByRole('link', { name: en.dashboard.call })).toBeVisible();
    await expect(main.getByRole('link', { name: en.dashboard.message })).toBeVisible();
    await expect(main.getByRole('link', { name: en.publicModes.openWhatsapp })).toHaveCount(0);
    await main.getByRole('button', { name: en.publicModes.cancelLocation }).click();
  }
  whatsapp = undefined;
  await page.reload();
  await expect(main.getByText(en.publicModes.locationNeedsWhatsapp)).toBeVisible();
  await expect(main.getByRole('button', { name: en.card.shareLocation })).toHaveCount(0);
  await expect(main.getByRole('link', { name: en.dashboard.call })).toBeVisible();
});
