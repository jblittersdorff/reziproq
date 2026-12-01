import { type EmailContent, emailContentSchema, internalLinkSchema } from './email.schema.js';

const copy = {
  de: {
    invitation: {
      subject: 'Einladung',
      body: 'Du wurdest eingeladen, Reziproq zu verwenden.',
      deadline: 'Frist',
      link: 'Einladung öffnen',
    },
    reminder: {
      subject: 'Erinnerung',
      body: 'Bitte denke an die folgende Aufgabe in Reziproq.',
      deadline: 'Frist',
      link: 'Aufgabe öffnen',
    },
    approval: {
      subject: 'Freigabe erforderlich',
      body: 'Für den folgenden Vorgang wird deine Freigabe benötigt.',
      deadline: 'Frist',
      link: 'Freigabe öffnen',
    },
    supplier_invitation: {
      subject: 'Einladung zur Zusammenarbeit',
      body: 'In Reziproq arbeitet ihr gemeinsam an eurer Beziehung. Du brauchst nur deinen Namen und einen Passkey, kein Passwort.',
      deadline: 'Der Link gilt bis',
      link: 'Einladung annehmen',
    },
    survey: {
      subject: 'Deine Einschätzung zur Zusammenarbeit',
      body: 'Wie läuft die Zusammenarbeit, und wie sollte sie sein? Die Fragen dauern nur wenige Minuten. Deine Antworten bleiben anonym: Niemand sieht, wer was geantwortet hat. Du brauchst kein Konto.',
      deadline: 'Bitte antworten bis',
      link: 'Fragen beantworten',
    },
    mention: {
      subject: 'Du wurdest erwähnt',
      body: 'Jemand hat dich in einem Kommentar erwähnt. Den Kommentar siehst du in Reziproq.',
      deadline: 'Frist',
      link: 'Kommentar öffnen',
    },
    export_ready: {
      subject: 'Dein Gesamtexport ist fertig',
      body: 'Der Gesamtexport deiner Organisation liegt bereit. Du kannst ihn 24 Stunden lang in Reziproq herunterladen.',
      deadline: 'Abrufbar bis',
      link: 'Export öffnen',
    },
    escalation: {
      subject: 'Eskalation',
      body: 'Der folgende Vorgang benötigt deine Aufmerksamkeit.',
      deadline: 'Frist',
      link: 'Vorgang öffnen',
    },
    // IN-06: nur Titel und Link, nie private Inhalte
    notification: {
      subject: 'Reziproq',
      body: 'In Reziproq wartet etwas auf dich.',
      deadline: 'Frist',
      link: 'In Reziproq öffnen',
    },
    digest: {
      subject: 'Dein Tag in Reziproq',
      body: 'Das Wichtigste für heute, kurz zusammengefasst.',
      deadline: 'Stand',
      link: 'Mein Tag öffnen',
    },
    // ZQ-01 Regel 5 (K2-b.6, E-K1-5): Die Mail sagt, dass Reziproq sie im Auftrag des Kunden schickt
    commitment_followup: {
      subject: 'Erinnerung von Reziproq',
      body: 'Bitte denkt an die folgende Zusage. Ist sie schon erfüllt, tragt es mit Beleg in Reziproq ein.',
      deadline: 'Frist',
      link: 'Zusage öffnen',
    },
    // BL-01 (K2-d.4): an Ansprechpartner ohne Konto, im Ton der Bildvorlage K2-Bestaetigen-Mobil (Sie)
    confirm_link: {
      subject: 'Bitte bestätigen',
      body: 'Bitte prüfen Sie kurz, ob es so stimmt. Sie brauchen dafür kein Konto.',
      deadline: 'Der Link gilt bis',
      link: 'Zusagen ansehen und bestätigen',
    },
    // BE-01 (K3-c.2): Anfrage für einen Beitrag, im Ton der Bildvorlage K3-Beitrag-Mobil (Sie)
    contribution_link: {
      subject: 'Ihr Beitrag zum Termin',
      body: 'Bitte tragen Sie Ihren Beitrag ein. Sie brauchen dafür kein Konto; ohne Beitrag wird der Punkt im Termin geklärt.',
      deadline: 'Der Link gilt bis',
      link: 'Beitrag eintragen',
    },
    // BE-01 (K3-c.4, E-K3-20): Erinnerung zwei Tage vor der Frist, gekennzeichnet als Nachricht von
    // Reziproq im Auftrag des Kunden; der Link ist neu, der aus der ersten Mail gilt weiter
    // WK-01 (K4-c.2, E-K4-12): Wirkung bestätigen per Link, ohne Konto, mit Rechenweg und Nachweis
    value_confirmation: {
      subject: 'Wirkung bestätigen',
      body: 'Bitte prüfen Sie den Rechenweg und den Nachweis und bestätigen Sie die Wirkung. Sie brauchen dafür kein Konto; erst mit Ihrer Bestätigung zählt der Wert als gesichert.',
      deadline: 'Der Link gilt bis',
      link: 'Rechenweg ansehen und bestätigen',
    },
    contribution_reminder: {
      subject: 'Erinnerung an Ihren Beitrag',
      body: 'Ihr Beitrag zum Termin fehlt noch. Sie brauchen dafür kein Konto; ohne Beitrag wird der Punkt im Termin geklärt.',
      deadline: 'Bitte bis',
      link: 'Beitrag eintragen',
    },
    // BL-01 (K2-d.5): Einmalcode, ohne Link; ein weitergeleiteter Link scheitert an ihm (E-K0-06)
    confirm_code: {
      subject: 'Ihr Code für Reziproq',
      body: 'Der Code gilt 10 Minuten. Haben Sie ihn nicht angefordert, ignorieren Sie diese Mail; ohne ihn öffnet niemand Ihre Zusagen.',
      deadline: '',
      link: '',
    },
    // PO-01 (K2-d.4): Der Text ist die Antwort selbst; die Zeile nennt nur den Weg über Reziproq
    mail_reply: {
      subject: '',
      body: '',
      deadline: '',
      link: '',
    },
  },
  en: {
    invitation: {
      subject: 'Invitation',
      body: 'You have been invited to use Reziproq.',
      deadline: 'Due date',
      link: 'Open invitation',
    },
    reminder: {
      subject: 'Reminder',
      body: 'Please remember the following task in Reziproq.',
      deadline: 'Due date',
      link: 'Open task',
    },
    approval: {
      subject: 'Approval required',
      body: 'Your approval is needed for the following item.',
      deadline: 'Due date',
      link: 'Open approval',
    },
    supplier_invitation: {
      subject: 'Invitation to collaborate',
      body: 'In Reziproq you work together on your relationship. All you need is your name and a passkey, no password.',
      deadline: 'The link is valid until',
      link: 'Accept invitation',
    },
    survey: {
      subject: 'Your view on our collaboration',
      body: 'How is the collaboration going, and how should it be? The questions take only a few minutes. Your answers stay anonymous: nobody sees who answered what. You do not need an account.',
      deadline: 'Please answer by',
      link: 'Answer the questions',
    },
    mention: {
      subject: 'You were mentioned',
      body: 'Someone mentioned you in a comment. You can read the comment in Reziproq.',
      deadline: 'Due date',
      link: 'Open comment',
    },
    export_ready: {
      subject: 'Your full export is ready',
      body: 'The full export of your organisation is ready. You can download it in Reziproq for 24 hours.',
      deadline: 'Available until',
      link: 'Open export',
    },
    escalation: {
      subject: 'Escalation',
      body: 'The following item needs your attention.',
      deadline: 'Due date',
      link: 'Open item',
    },
    notification: {
      subject: 'Reziproq',
      body: 'Something is waiting for you in Reziproq.',
      deadline: 'Due date',
      link: 'Open in Reziproq',
    },
    digest: {
      subject: 'Your day in Reziproq',
      body: 'The most important things for today, in brief.',
      deadline: 'As of',
      link: 'Open My day',
    },
    commitment_followup: {
      subject: 'Reminder from Reziproq',
      body: 'Please remember the following commitment. If it is already fulfilled, record it with evidence in Reziproq.',
      deadline: 'Due date',
      link: 'Open commitment',
    },
    confirm_link: {
      subject: 'Please confirm',
      body: 'Please check briefly whether this is correct. You do not need an account.',
      deadline: 'The link is valid until',
      link: 'View and confirm commitments',
    },
    contribution_link: {
      subject: 'Your contribution to the meeting',
      body: 'Please enter your contribution. You do not need an account; without a contribution the item is clarified in the meeting.',
      deadline: 'The link is valid until',
      link: 'Enter contribution',
    },
    value_confirmation: {
      subject: 'Please confirm the impact',
      body: 'Please check the calculation and the evidence and confirm the impact. You do not need an account; the value only counts as secured once you confirm it.',
      deadline: 'The link is valid until',
      link: 'View calculation and confirm',
    },
    contribution_reminder: {
      subject: 'Reminder of your contribution',
      body: 'Your contribution to the meeting is still missing. You do not need an account; without a contribution the item is clarified in the meeting.',
      deadline: 'Please by',
      link: 'Enter contribution',
    },
    confirm_code: {
      subject: 'Your code for Reziproq',
      body: 'The code is valid for 10 minutes. If you did not request it, ignore this mail; without it nobody opens your commitments.',
      deadline: '',
      link: '',
    },
    mail_reply: {
      subject: '',
      body: '',
      deadline: '',
      link: '',
    },
  },
} as const;

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export function buildEmailLink(webAppUrl: string, path: string): string {
  const safePath = internalLinkSchema.parse(path);
  const base = new URL(webAppUrl);
  if (base.protocol !== 'https:' && base.protocol !== 'http:') {
    throw new Error('WEB_APP_URL muss HTTP oder HTTPS verwenden.');
  }
  const url = new URL(safePath, base);
  if (url.origin !== base.origin) throw new Error('E-Mail-Link verweist nicht auf Reziproq.');
  return url.toString();
}

const paragraphs = (text: string) =>
  text
    .split(/\r?\n\s*\r?\n/u)
    .map(
      (block) =>
        `<p>${block
          .split(/\r?\n/u)
          .map((line) => escapeHtml(line))
          .join('<br>')}</p>`,
    )
    .join('');

/**
 * PO-01 (K2-d.4, E-K2-15): Antwort an den Lieferanten im Namen der Person. Betreff und Text sind
 * die freigegebene Antwort; Absendername ist die Person, Antworten gehen an ihre Adresse. Eine
 * Zeile am Ende nennt den Weg über Reziproq.
 */
export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
  /** Nur mail_reply: Name der Person als Absendername */
  fromName?: string;
  /** Nur mail_reply: Antworten an ihre Adresse */
  replyTo?: string;
}

function renderReply(safe: EmailContent): RenderedEmail {
  const sender = safe.sender ?? '';
  const footer =
    safe.locale === 'de'
      ? `Gesendet über Reziproq im Namen von ${sender}.`
      : `Sent via Reziproq on behalf of ${sender}.`;
  const body = safe.message ?? '';
  return {
    subject: safe.title,
    text: `${body}\n\n-- \n${footer}`,
    html: [
      `<html lang="${safe.locale}"><body>`,
      paragraphs(body),
      `<p>-- <br>${escapeHtml(footer)}</p>`,
      '</body></html>',
    ].join(''),
    fromName: sender,
    ...(safe.replyTo ? { replyTo: safe.replyTo } : {}),
  };
}

/**
 * BL-01 (K2-d.5, E-K0-06): Einmalcode für einen Bestätigungslink. Der Code ist der Titel und steht
 * im Betreff, damit er auf dem Telefon ohne Öffnen lesbar ist; die Mail hat keinen Link.
 */
function renderCode(safe: EmailContent): RenderedEmail {
  const language = copy[safe.locale].confirm_code;
  const de = safe.locale === 'de';
  const greeting = safe.firstName
    ? de
      ? `Guten Tag ${safe.firstName},`
      : `Hello ${safe.firstName},`
    : de
      ? 'Guten Tag,'
      : 'Hello,';
  const intro = safe.sender
    ? de
      ? `Ihr Code, um die Zusagen von ${safe.sender} zu öffnen:`
      : `Your code to open the commitments from ${safe.sender}:`
    : de
      ? 'Ihr Code:'
      : 'Your code:';
  return {
    subject: `${language.subject}: ${safe.title}`,
    text: [greeting, intro, safe.title, language.body].join('\n\n'),
    html: [
      `<html lang="${safe.locale}"><body>`,
      `<p>${escapeHtml(greeting)}</p>`,
      `<p>${escapeHtml(intro)}</p>`,
      `<h1>${escapeHtml(safe.title)}</h1>`,
      `<p>${escapeHtml(language.body)}</p>`,
      '</body></html>',
    ].join(''),
  };
}

export function renderEmail(content: EmailContent, webAppUrl: string): RenderedEmail {
  const safe = emailContentSchema.parse(content);
  if (safe.template === 'mail_reply') return renderReply(safe);
  if (safe.template === 'confirm_code') return renderCode(safe);
  const language = copy[safe.locale][safe.template];
  const url = buildEmailLink(webAppUrl, safe.link ?? '');
  // BL-01 und BE-01: an Ansprechpartner ohne Konto, in der Sie-Form
  const formal =
    safe.template === 'confirm_link' ||
    safe.template === 'contribution_link' ||
    safe.template === 'contribution_reminder';
  const greeting = safe.firstName
    ? safe.locale === 'de'
      ? `${formal ? 'Guten Tag' : 'Hallo'} ${safe.firstName},`
      : `Hello ${safe.firstName},`
    : safe.locale === 'de'
      ? formal
        ? 'Guten Tag,'
        : 'Hallo,'
      : 'Hello,';
  const deadlineText = safe.deadline ? `${language.deadline}: ${safe.deadline}` : '';
  // Einladung eines Lieferanten (LIF-01): Wer einlädt, steht vor dem Kunden im Titel. Erinnerung an
  // eine Zusage (K2-b.6): die Kennzeichnung als Nachricht von Reziproq im Auftrag des Kunden.
  const senderText = !safe.sender
    ? ''
    : safe.template === 'commitment_followup' || safe.template === 'contribution_reminder'
      ? safe.locale === 'de'
        ? `Nachricht von Reziproq im Auftrag von ${safe.sender}.`
        : `Message from Reziproq on behalf of ${safe.sender}.`
      : safe.template === 'contribution_link'
        ? safe.locale === 'de'
          ? `${safe.sender} bittet Sie um einen Beitrag.`
          : `${safe.sender} asks you for a contribution.`
        : formal
          ? safe.locale === 'de'
            ? `${safe.sender} hat Zusagen aus Ihrer Mail in Reziproq eingetragen.`
            : `${safe.sender} has recorded commitments from your mail in Reziproq.`
          : safe.locale === 'de'
            ? `${safe.sender} von ${safe.title} lädt dich ein.`
            : `${safe.sender} from ${safe.title} invites you.`;
  // Bei der Einladung steht der Kunde schon im Satz; sonst kommt der Titel als eigene Zeile
  const titleLine =
    senderText && safe.template !== 'commitment_followup' && !formal ? '' : safe.title;
  const text = [
    greeting,
    senderText,
    language.body,
    safe.message ?? '',
    titleLine,
    deadlineText,
    `${language.link}: ${url}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const deadlineHtml = safe.deadline
    ? `<p>${escapeHtml(language.deadline)}: ${escapeHtml(safe.deadline)}</p>`
    : '';

  return {
    subject: `${language.subject}: ${safe.title}`,
    text,
    html: [
      `<html lang="${safe.locale}"><body>`,
      `<p>${escapeHtml(greeting)}</p>`,
      senderText ? `<p>${escapeHtml(senderText)}</p>` : '',
      `<p>${escapeHtml(language.body)}</p>`,
      `<h1>${escapeHtml(safe.title)}</h1>`,
      safe.message
        ? `<blockquote>${safe.message
            .split(/\r?\n/u)
            .map((line) => escapeHtml(line))
            .join('<br>')}</blockquote>`
        : '',
      deadlineHtml,
      `<p><a href="${escapeHtml(url)}">${escapeHtml(language.link)}</a></p>`,
      '</body></html>',
    ].join(''),
  };
}
