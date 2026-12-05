import { expect, type Page, test } from '@playwright/test';
import type { ConfirmLinkView, ValueFolder } from '@reziproq/shared';

// BL-01 (K2-d.5b): Seite /b/<token> nach der Vorlage K2-Bestaetigen-Mobil. Der Passkey entsteht im
// Browser wirklich (virtueller Authenticator von Chrome); die API ist nachgebaut, ihre Prüfung des
// Passkeys deckt bl-01.test.ts der API ab. T2-BL2: bei 390 px ohne seitliches Scrollen, Knöpfe
// mindestens 52 px hoch. Mit UX_SHOTS entstehen Bilder.

// Ohne Konto spricht die Seite die Sprache des Browsers
test.use({ locale: 'de-DE' });

const token = 'e'.repeat(43);
const session = 'f'.repeat(43);
const base: ConfirmLinkView = {
  status: 'open',
  stage: 'code',
  name: 'Kim Kaiser',
  emailHint: 'k•••@rheintal.example',
  buyer: 'Hollmann Antriebe',
  supplier: 'Rheintal Elektronik',
  sender: 'Jan-Luka von Blittersdorff',
  mailSentAt: '2026-11-23T08:12:00.000Z',
  expiresAt: '2026-12-07T06:30:00.000Z',
  usedAt: null,
  result: null,
  commitments: null,
  purpose: 'commitment',
  contributions: null,
  meetingTitle: null,
  meetingStartsAt: null,
  value: null,
  roadmap: null,
};
const commitments: NonNullable<ConfirmLinkView['commitments']> = [
  {
    id: '0190a0a0-0000-7000-8000-0000000e0001',
    title: '8D-Bericht Charge 4711',
    side: 'supplier',
    ownerName: 'Nils Ott',
    dueOn: '2026-11-27',
    confirmed: false,
  },
  {
    id: '0190a0a0-0000-7000-8000-0000000e0002',
    title: 'Musterteile Starrflex',
    side: 'supplier',
    ownerName: 'Kim Kaiser',
    dueOn: '2026-12-11',
    confirmed: false,
  },
  {
    id: '0190a0a0-0000-7000-8000-0000000e0003',
    title: 'Zeichnung Rev. C',
    side: 'buyer',
    ownerName: 'Jan-Luka von Blittersdorff',
    dueOn: '2026-11-30',
    confirmed: false,
  },
];
const b64url = (text: string) => Buffer.from(text).toString('base64url');

async function shot(page: Page, name: string, width: number) {
  await page.waitForLoadState('networkidle');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bl-01-${name}-${width}.png`,
      fullPage: true,
    });
  }
}

/** T2-BL2: jeder sichtbare Knopf mindestens 52 px hoch */
async function buttonsTall(page: Page) {
  const heights = await page
    .getByRole('main')
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(52);
}

/** Virtueller Authenticator von Chrome: der Passkey entsteht im Browser wirklich */
async function authenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
}

const registration = (user: string, name: string, displayName: string) => ({
  registration: {
    challenge: b64url('challenge-registrierung'),
    rp: { name: 'Reziproq', id: 'localhost' },
    user: { id: b64url(user), name, displayName },
    pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
    timeout: 60000,
    attestation: 'none',
    authenticatorSelection: { residentKey: 'discouraged', userVerification: 'preferred' },
  },
});

for (const width of [390, 1440]) {
  test(`Bestätigen per Link mit Code und Passkey (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await authenticator(page);
    let registered: unknown = null;
    let confirmed = false;
    await page.route(`**/api/bestaetigen/${token}**`, async (route) => {
      const request = route.request();
      const rest = request.url().split(`/api/bestaetigen/${token}`)[1] ?? '';
      const withSession = request.headers()['x-bestaetigen-sitzung'] === session;
      if (request.method() === 'GET') {
        if (confirmed) {
          return route.fulfill({
            json: {
              ...base,
              status: 'used',
              stage: 'login',
              usedAt: '2026-11-23T09:30:00.000Z',
              result: 'confirmed',
            },
          });
        }
        return route.fulfill({
          json: withSession ? { ...base, stage: 'ready', commitments } : base,
        });
      }
      if (rest === '/code') return route.fulfill({ json: { emailHint: base.emailHint } });
      if (rest === '/code/pruefen') {
        return route.fulfill({
          json: registration('link-kim', 'kim@rheintal.example', 'Kim Kaiser'),
        });
      }
      if (rest === '/passkey') {
        registered = request.postDataJSON();
        return route.fulfill({ json: { session } });
      }
      if (rest === '/bestaetigen' && withSession) {
        confirmed = true;
        return route.fulfill({
          json: {
            ...base,
            status: 'used',
            stage: 'login',
            usedAt: '2026-11-23T09:30:00.000Z',
            result: 'confirmed',
          },
        });
      }
      return route.fulfill({ status: 409, json: { statusCode: 409, code: 'sitzung_abgelaufen' } });
    });

    await page.goto(`/b/${token}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Hollmann Antriebe bittet Sie, Zusagen zu bestätigen',
      }),
    ).toBeVisible();
    await buttonsTall(page);
    await shot(page, 'code', width);
    await page.getByRole('button', { name: 'Code senden' }).click();
    await page.getByLabel('Code aus der Mail').fill('123456');
    await page.getByRole('button', { name: 'Weiter' }).click();
    await page.getByRole('button', { name: 'Passkey anlegen' }).click();

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Hollmann Antriebe hat 3 Zusagen aus Ihrer Mail eingetragen',
      }),
    ).toBeVisible();
    // Der Browser hat wirklich einen Passkey angelegt und die Antwort geschickt
    expect(registered).toMatchObject({ response: { type: 'public-key' } });
    const group = page.getByRole('region', { name: 'Gemeinsam mit Hollmann Antriebe' });
    await expect(group).toContainText('8D-Bericht Charge 4711 bis Fr 27.11.');
    await expect(group).toContainText('Ihre Seite · Nils Ott');
    await buttonsTall(page);
    await shot(page, 'zusagen', width);

    await page.getByRole('button', { name: 'Alle drei bestätigen' }).click();
    await expect(page.getByText('Bereits bestätigt am 23.11.2026')).toBeVisible();
    await shot(page, 'bestaetigt', width);
  });
}

/** WK-01 (K4-c.4): die Mappe „Wirkung freigeben“, wie Nina Graf (Controlling) sie per Link sieht */
const valueView: ConfirmLinkView = {
  ...base,
  name: 'Nina Graf',
  emailHint: 'n•••@hollmann.example',
  purpose: 'value_confirmation',
};
const folder: ValueFolder = {
  id: '0190a0a0-0000-7000-8000-0000000f0001',
  relationshipId: '0190a0a0-0000-7000-8000-0000000f0002',
  relationshipName: 'Rheintal Elektronik',
  initiativeId: '0190a0a0-0000-7000-8000-0000000f0003',
  initiativeTitle: 'Preis Leiterplatten',
  valueType: 'ebit',
  lever: 'price',
  pnlLine: 'Materialaufwand',
  currency: 'EUR',
  state: 'freigegeben',
  months: [
    {
      month: '2026-07-01',
      cents: 8_190_00,
      planCents: 7_000_00,
      inputs: { price_new: '1195', quantity: '21000' },
    },
    {
      month: '2026-08-01',
      cents: 8_050_00,
      planCents: 7_400_00,
      inputs: { price_new: '1199', quantity: '23000' },
    },
    {
      month: '2026-09-01',
      cents: 7_750_00,
      planCents: 7_900_00,
      inputs: { price_new: '1203', quantity: '25000' },
    },
  ],
  cents: 23_990_00,
  planCents: 22_300_00,
  planDeviationPct: 8,
  rule: {
    templateVersion: 1,
    baselineVersion: 1,
    baseline: { price_old: '1234' },
    frozenAt: '2026-01-10T09:00:00.000Z',
  },
  evidence: {
    text: 'Neuer Rahmenvertrag seit Januar 2026',
    byName: 'Sara Ost',
    at: '2026-02-01T15:00:00.000Z',
  },
  attention: [
    { kind: 'saving_drops', since: '2026-08-01', fromCents: 39, toCents: 31 },
    { kind: 'below_plan', month: '2026-09-01' },
  ],
  computedAt: '2026-10-02T07:00:00.000Z',
  release: { byName: 'Jan-Luka von Blittersdorff', at: '2026-11-23T08:00:00.000Z' },
  confirmation: null,
  deferrals: [],
  rejection: null,
  securedNowCents: 412_000_00,
  securedAfterCents: 435_990_00,
  owner: 'Sara Ost',
  controlling: 'Nina Graf',
  token: 'stand',
  can: { release: false, defer: false, confirm: true },
};

for (const width of [390, 1440]) {
  test(`WK-01 (K4-c.4): Wirkung bestätigen per Link (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await authenticator(page);
    let decided: unknown = null;
    await page.route(`**/api/bestaetigen/${token}**`, async (route) => {
      const request = route.request();
      const rest = request.url().split(`/api/bestaetigen/${token}`)[1] ?? '';
      const withSession = request.headers()['x-bestaetigen-sitzung'] === session;
      const used = {
        ...valueView,
        status: 'used',
        stage: 'login',
        usedAt: '2026-11-24T09:30:00.000Z',
        result: 'confirmed',
      };
      if (request.method() === 'GET') {
        if (decided) return route.fulfill({ json: used });
        return route.fulfill({
          json: withSession ? { ...valueView, stage: 'ready', value: folder } : valueView,
        });
      }
      if (rest === '/code') return route.fulfill({ json: { emailHint: valueView.emailHint } });
      if (rest === '/code/pruefen') {
        return route.fulfill({
          json: registration('link-nina', 'nina-graf@hollmann.example', 'Nina Graf'),
        });
      }
      if (rest === '/passkey') return route.fulfill({ json: { session } });
      if (rest === '/wert' && withSession) {
        decided = request.postDataJSON();
        return route.fulfill({ json: used });
      }
      return route.fulfill({ status: 409, json: { statusCode: 409, code: 'sitzung_abgelaufen' } });
    });

    await page.goto(`/b/${token}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Hollmann Antriebe bittet Sie, eine Wirkung zu bestätigen',
      }),
    ).toBeVisible();
    await expect(page.getByText('für Hollmann Antriebe')).toBeVisible();
    await page.getByRole('button', { name: 'Code senden' }).click();
    await page.getByLabel('Code aus der Mail').fill('123456');
    await page.getByRole('button', { name: 'Weiter' }).click();
    await page.getByRole('button', { name: 'Passkey anlegen' }).click();

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /^Bestätigen: Preis Leiterplatten im dritten Quartal, 24,0\sT€$/,
      }),
    ).toBeVisible();
    const circuit = page.getByRole('region', { name: 'Rechenweg · Monatswerte' });
    await expect(circuit).toContainText(/11,95\s€ × 21\.000 Stück/);
    await buttonsTall(page);
    await shot(page, 'wert', width);

    await page.getByRole('checkbox', { name: 'Initiative ist realisiert (R5)' }).click();
    await page.getByRole('button', { name: 'Bestätigen' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Bestätigt am 24.11.2026' }),
    ).toBeVisible();
    expect(decided).toEqual({ result: 'confirmed', realized: true });
    await shot(page, 'wert-bestaetigt', width);
  });
}
