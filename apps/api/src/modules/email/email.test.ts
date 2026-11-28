import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmailDelivery } from './email.schema.js';
import { emailTemplates } from './email.schema.js';
import { EmailService } from './email.service.js';
import type { EmailOutboxStore, EmailTransport } from './email.types.js';
import { EmailProcessor } from './email-processor.js';
import { buildEmailLink, renderEmail } from './templates.js';

const delivery: EmailDelivery = {
  id: '019d9e8e-1b2c-7a8b-9c0d-123456789abc',
  template: 'invitation',
  locale: 'de',
  recipient: 'ada@example.com',
  firstName: 'Ada',
  title: 'Bewertung Beispiel AG (Demo)',
  deadline: '30. Juni 2027',
  link: '/bewertungen/123',
};

describe('QS-01 E-Mail-Vorlagen', () => {
  it.each(
    (['invitation', 'reminder', 'approval', 'escalation'] as const).flatMap((template) =>
      (['de', 'en'] as const).map((locale) => [template, locale] as const),
    ),
  )('rendert %s auf %s mit Titel und Link', (template, locale) => {
    const result = renderEmail(
      { template, locale, title: delivery.title, link: delivery.link },
      'https://app.example.com',
    );

    expect(result.subject).toContain(delivery.title);
    expect(result.text).toContain('https://app.example.com/bewertungen/123');
    expect(result.html).toContain('href="https://app.example.com/bewertungen/123"');
  });

  it('escaped HTML-Inhalte und lehnt zusätzliche Variablen ab', () => {
    const result = renderEmail(
      {
        template: 'reminder',
        locale: 'en',
        title: '<script>alert(1)</script>',
        link: '/fragen',
      },
      'https://app.example.com',
    );
    expect(result.html).toContain('&lt;script&gt;');
    expect(result.html).not.toContain('<script>');

    expect(() =>
      new EmailService().prepare({
        recipient: 'ada@example.com',
        template: 'reminder',
        locale: 'en',
        title: 'A reminder',
        link: '/fragen',
        confidentialDetails: 'not allowed',
      }),
    ).toThrow();
  });

  it.each(emailTemplates)('lehnt nicht erlaubte Variablen für %s ab', (template) => {
    expect(() =>
      new EmailService().prepare({
        recipient: 'ada@example.com',
        template,
        locale: 'de',
        title: 'Eine Einladung',
        link: '/fragen',
        privateSpend: 'not allowed',
      }),
    ).toThrow();
  });

  it.each(['de', 'en'] as const)(
    'die Einladung eines Lieferanten nennt Kunde, SRO, Frist und Nachricht (%s, LIF-01)',
    (locale) => {
      const result = renderEmail(
        {
          template: 'supplier_invitation',
          locale,
          title: 'Test-OEM (Demo)',
          sender: 'Lena Berger',
          deadline: '15. November 2026',
          message: 'Hallo Kim,\n<b>bis bald</b>',
          link: '/einladung/abcDEF_123-abcDEF_123-abc',
        },
        'https://app.example.com',
      );
      expect(result.subject).toContain('Test-OEM (Demo)');
      expect(result.text).toContain('Lena Berger');
      expect(result.text).toContain('15. November 2026');
      expect(result.text).toContain('Hallo Kim,\n<b>bis bald</b>');
      expect(result.html).toContain('Hallo Kim,<br>&lt;b&gt;bis bald&lt;/b&gt;');
      expect(result.html).toContain(
        'href="https://app.example.com/einladung/abcDEF_123-abcDEF_123-abc"',
      );
    },
  );

  it('eine Nachricht mit Steuerzeichen außer Zeilenumbrüchen wird abgelehnt', () => {
    expect(() =>
      new EmailService().prepare({
        recipient: 'kim@example.com',
        template: 'supplier_invitation',
        locale: 'de',
        title: 'Test-OEM (Demo)',
        message: 'Hallo\u0007',
        link: '/einladung/abc',
      }),
    ).toThrow();
  });

  it.each(['https://evil.example', '//evil.example', '/fragen?token=secret', '/a/../b'])(
    'lehnt unsicheren E-Mail-Link %s ab',
    (link) => {
      expect(() => buildEmailLink('https://app.example.com', link)).toThrow();
    },
  );
});

describe('QS-01 Outbox-Verarbeitung', () => {
  afterEach(() => vi.restoreAllMocks());

  it('versendet ein Outbox-Ereignis auch bei wiederholtem Job nur einmal', async () => {
    const claimNext = vi.fn<EmailOutboxStore['claimNext']>();
    claimNext.mockResolvedValueOnce(delivery).mockResolvedValue(null);
    const outbox: EmailOutboxStore = {
      claimNext,
      markSent: vi.fn<EmailOutboxStore['markSent']>().mockResolvedValue(undefined),
      markFailed: vi.fn<EmailOutboxStore['markFailed']>().mockResolvedValue(undefined),
      reminderOrganizations: vi
        .fn<EmailOutboxStore['reminderOrganizations']>()
        .mockResolvedValue([]),
    };
    const sendMail = vi.fn<EmailTransport['sendMail']>().mockResolvedValue(undefined);
    const processor = new EmailProcessor(outbox, { sendMail });

    await processor.processPending();
    await processor.processPending();

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(outbox.markSent).toHaveBeenCalledWith(delivery.id);
  });

  it('protokolliert einen Versandfehler und versucht die Mail beim nächsten Job erneut', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const claimNext = vi.fn<EmailOutboxStore['claimNext']>();
    claimNext
      .mockResolvedValueOnce(delivery)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(delivery)
      .mockResolvedValueOnce(null);
    const outbox: EmailOutboxStore = {
      claimNext,
      markSent: vi.fn<EmailOutboxStore['markSent']>().mockResolvedValue(undefined),
      markFailed: vi.fn<EmailOutboxStore['markFailed']>().mockResolvedValue(undefined),
      reminderOrganizations: vi
        .fn<EmailOutboxStore['reminderOrganizations']>()
        .mockResolvedValue([]),
    };
    const sendMail = vi
      .fn<EmailTransport['sendMail']>()
      .mockRejectedValueOnce(new Error('SMTP temporarily unavailable'))
      .mockResolvedValueOnce(undefined);
    const processor = new EmailProcessor(outbox, { sendMail });

    await processor.processPending();
    await processor.processPending();

    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(outbox.markFailed).toHaveBeenCalledWith(delivery.id);
    expect(outbox.markSent).toHaveBeenCalledWith(delivery.id);
  });
});

describe('WG-01 Bezeichnung in Mails', () => {
  it('Titel und Nachricht tragen die Bezeichnung des Kunden', () => {
    const payload = new EmailService().prepare(
      {
        template: 'reminder',
        locale: 'de',
        recipient: 'ada@example.com',
        title: 'Warengruppenstrategie Elektronik',
        link: '/warengruppen',
        message: 'Bitte prüfe die Warengruppe.',
      },
      { categoryLabel: { singular: 'Werkstoffgruppe', plural: 'Werkstoffgruppen' } },
    );
    expect(payload.title).toBe('Werkstoffgruppenstrategie Elektronik');
    expect(payload.message).toBe('Bitte prüfe die Werkstoffgruppe.');
  });
});

describe('PO-01, BL-01 (K2-d.4): Antwort an den Lieferanten und Bestätigungslink', () => {
  const reply = {
    template: 'mail_reply' as const,
    locale: 'de' as const,
    title: 'AW: Musterteile Starrflex und 8D 4711',
    sender: 'Jan-Luka von Blittersdorff (Hollmann Antriebe)',
    replyTo: 'jan-luka@hollmann.example',
    message:
      'Guten Tag Kim Kaiser,\n\nso halten wir es fest:\n- Musterteile <Starrflex> bis Fr 11.12.\n\nViele Grüße\nJan-Luka',
  };

  it('die Antwort ist die freigegebene Mail: Betreff, Text, Name der Person, Antworten an sie', () => {
    const result = renderEmail(reply, 'https://app.example.com');
    expect(result.subject).toBe('AW: Musterteile Starrflex und 8D 4711');
    expect(result.fromName).toBe('Jan-Luka von Blittersdorff (Hollmann Antriebe)');
    expect(result.replyTo).toBe('jan-luka@hollmann.example');
    expect(result.text).toBe(
      `${reply.message}\n\n-- \nGesendet über Reziproq im Namen von Jan-Luka von Blittersdorff (Hollmann Antriebe).`,
    );
    expect(result.html).toContain('<p>Guten Tag Kim Kaiser,</p>');
    expect(result.html).toContain('- Musterteile &lt;Starrflex&gt; bis Fr 11.12.');
    expect(result.html).not.toContain('href=');
  });

  it('Regeln je Vorlage: die Antwort ohne Link, mit Antwortadresse; andere nicht', () => {
    const prepare = (input: Record<string, unknown>) =>
      new EmailService().prepare({ recipient: 'kim@rheintal.example', ...input });
    expect(prepare(reply)).toMatchObject({ template: 'mail_reply', replyTo: reply.replyTo });
    expect(() => prepare({ ...reply, link: '/heute' })).toThrow();
    expect(() => prepare({ ...reply, replyTo: undefined })).toThrow();
    // Eine lange Antwort ist erlaubt, eine lange Nachricht in anderen Vorlagen nicht
    expect(prepare({ ...reply, message: 'x'.repeat(4000) }).message).toHaveLength(4000);
    const link = {
      template: 'confirm_link',
      locale: 'de',
      title: '2 Zusagen aus Ihrer Mail an Hollmann Antriebe',
      link: '/b/abcDEF_123-abcDEF_123-abcDEF_123-abcDEF_1234',
    };
    expect(() => prepare({ ...link, message: 'x'.repeat(501) })).toThrow();
    expect(() => prepare({ ...link, replyTo: 'jan-luka@hollmann.example' })).toThrow();
    expect(() => prepare({ ...link, link: undefined })).toThrow();
  });

  it('der Link siezt wie die Bildvorlage, nennt die Zusagen, die Frist und braucht kein Konto', () => {
    const result = renderEmail(
      {
        template: 'confirm_link',
        locale: 'de',
        firstName: 'Kim Kaiser',
        title: '2 Zusagen aus Ihrer Mail an Hollmann Antriebe',
        sender: 'Jan-Luka von Blittersdorff (Hollmann Antriebe)',
        message:
          '- Musterteile Starrflex bis Fr 11.12. (Kim Kaiser)\n- Zeichnung Rev. C bis Mo 30.11. (Hollmann Antriebe · Jan-Luka)',
        deadline: 'Mo 07.12.',
        link: '/b/abcDEF_123-abcDEF_123-abcDEF_123-abcDEF_1234',
      },
      'https://app.example.com',
    );
    expect(result.subject).toBe('Bitte bestätigen: 2 Zusagen aus Ihrer Mail an Hollmann Antriebe');
    expect(result.text.split('\n\n')).toEqual([
      'Guten Tag Kim Kaiser,',
      'Jan-Luka von Blittersdorff (Hollmann Antriebe) hat Zusagen aus Ihrer Mail in Reziproq eingetragen.',
      'Bitte prüfen Sie kurz, ob es so stimmt. Sie brauchen dafür kein Konto.',
      '- Musterteile Starrflex bis Fr 11.12. (Kim Kaiser)\n- Zeichnung Rev. C bis Mo 30.11. (Hollmann Antriebe · Jan-Luka)',
      '2 Zusagen aus Ihrer Mail an Hollmann Antriebe',
      'Der Link gilt bis: Mo 07.12.',
      'Zusagen ansehen und bestätigen: https://app.example.com/b/abcDEF_123-abcDEF_123-abcDEF_123-abcDEF_1234',
    ]);
    expect(result.fromName).toBeUndefined();
  });

  it('der Versand trägt den Namen der Person und Antworten gehen an sie', async () => {
    const claimNext = vi.fn<EmailOutboxStore['claimNext']>();
    claimNext
      .mockResolvedValueOnce({ id: delivery.id, recipient: 'kim@rheintal.example', ...reply })
      .mockResolvedValue(null);
    const outbox: EmailOutboxStore = {
      claimNext,
      markSent: vi.fn<EmailOutboxStore['markSent']>().mockResolvedValue(undefined),
      markFailed: vi.fn<EmailOutboxStore['markFailed']>().mockResolvedValue(undefined),
      reminderOrganizations: vi
        .fn<EmailOutboxStore['reminderOrganizations']>()
        .mockResolvedValue([]),
    };
    const sendMail = vi.fn<EmailTransport['sendMail']>().mockResolvedValue(undefined);
    await new EmailProcessor(outbox, { sendMail }).processPending();
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: {
          name: 'Jan-Luka von Blittersdorff (Hollmann Antriebe)',
          address: 'noreply@reziproq.de',
        },
        to: 'kim@rheintal.example',
        replyTo: 'jan-luka@hollmann.example',
        subject: 'AW: Musterteile Starrflex und 8D 4711',
      }),
    );
  });
});

describe('BL-01 (K2-d.5): Einmalcode zum Bestätigungslink', () => {
  it('der Code steht im Betreff und als Titel, die Mail hat keinen Link', () => {
    const result = renderEmail(
      {
        template: 'confirm_code',
        locale: 'de',
        firstName: 'Kim Kaiser',
        title: '482913',
        sender: 'Hollmann Antriebe',
      },
      'https://app.example.com',
    );
    expect(result.subject).toBe('Ihr Code für Reziproq: 482913');
    expect(result.text.split('\n\n')).toEqual([
      'Guten Tag Kim Kaiser,',
      'Ihr Code, um die Zusagen von Hollmann Antriebe zu öffnen:',
      '482913',
      'Der Code gilt 10 Minuten. Haben Sie ihn nicht angefordert, ignorieren Sie diese Mail; ohne ihn öffnet niemand Ihre Zusagen.',
    ]);
    expect(result.html).not.toContain('href=');
    expect(() =>
      new EmailService().prepare({
        recipient: 'kim@rheintal.example',
        template: 'confirm_code',
        locale: 'de',
        title: '482913',
        link: '/b/abc',
      }),
    ).toThrow();
  });
});
