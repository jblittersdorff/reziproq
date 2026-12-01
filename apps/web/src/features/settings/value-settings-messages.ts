import { defineMessages } from '@/lib/i18n';

// WK-01 (K4-c.6, E-K4-12, E-K4-19): Einstellungen „Wert“ mit Jahresziel und Empfänger Controlling.

const de = {
  title: 'Wert',
  purpose: 'Jahresziel für Ergebnisse und wer die Wirkung bestätigt.',
  navHint: 'Jahresziel und Empfänger Controlling',
  loading: 'Einstellungen werden geladen …',
  failed: 'Die Einstellungen ließen sich nicht laden.',
  failedSave: 'Das Speichern hat nicht geklappt. Bitte noch einmal versuchen.',
  save: 'Speichern',
  goalLabel: (year: number) => `Jahresziel EBIT ${year}`,
  goalField: (year: number) => `Jahresziel EBIT ${year} in Euro`,
  goalDetail: 'Ergebnisse misst das gesicherte EBIT an diesem Ziel.',
  goalMissing: 'Noch kein Jahresziel',
  goalMissingDetail: 'Ohne Jahresziel zählt Ergebnisse die Ziele je Beziehung zusammen.',
  goalSet: 'Ziel festlegen',
  goalChange: 'Ziel ändern',
  goalSaved: 'Jahresziel gespeichert.',
  goalReadOnly: 'Das Jahresziel legen Admins und Leads fest.',
  controllingLabel: 'Empfänger Controlling',
  controllingText:
    'Gibt jemand eine Wirkung an das Controlling, bekommt diese Person den Link „Wirkung bestätigen“. Ein Konto braucht sie nicht.',
  name: 'Name',
  email: 'Mail',
  invalid: 'Bitte Name und eine gültige Mail angeben, oder beides leeren.',
  controllingSaved: 'Empfänger Controlling gespeichert.',
  controllingMissing: 'Noch kein Empfänger',
  controllingReadOnly: 'Den Empfänger legen Admins fest.',
};

export const valueSettingsMessages = defineMessages({
  de,
  en: {
    title: 'Value',
    purpose: 'Annual goal for results and who confirms the impact.',
    navHint: 'Annual goal and controlling recipient',
    loading: 'Loading settings …',
    failed: 'The settings could not be loaded.',
    failedSave: 'Saving did not work. Please try again.',
    save: 'Save',
    goalLabel: (year: number) => `Annual EBIT goal ${year}`,
    goalField: (year: number) => `Annual EBIT goal ${year} in euros`,
    goalDetail: 'Results measures the secured EBIT against this goal.',
    goalMissing: 'No annual goal yet',
    goalMissingDetail: 'Without an annual goal, results adds up the goals per relationship.',
    goalSet: 'Set goal',
    goalChange: 'Change goal',
    goalSaved: 'Annual goal saved.',
    goalReadOnly: 'Admins and leads set the annual goal.',
    controllingLabel: 'Controlling recipient',
    controllingText:
      'When someone sends an impact to controlling, this person gets the “Confirm impact” link. No account is needed.',
    name: 'Name',
    email: 'Email',
    invalid: 'Please enter a name and a valid email, or clear both.',
    controllingSaved: 'Controlling recipient saved.',
    controllingMissing: 'No recipient yet',
    controllingReadOnly: 'Admins set the recipient.',
  } satisfies typeof de,
});
