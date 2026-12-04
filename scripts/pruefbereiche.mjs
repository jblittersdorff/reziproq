// Hilfen für die Prüfstufen (scripts/pruefen.mjs). Seit der Teststrategie (E-K0-41,
// docs/teststrategie.md) wählt das Commit-Tor E2E-Specs nicht mehr nach Bereichen, sondern nimmt die
// geänderten Specs und eine Rauchprobe; alle Specs laufen im vollen Lauf am Paketende.

/**
 * Sammeldateien (E-K0-38): Sie bündeln nur Aufrufe und Exporte; ob die Aufrufer noch passen, prüft die
 * Typprüfung. In check:schnell sind sie kein Ausgangspunkt für „Unit-Tests zu geänderten Dateien“,
 * sonst wird daraus ein voller Lauf.
 */
export const collectors = [
  /^apps\/web\/src\/lib\/api\.ts$/,
  /^packages\/db\/src\/index\.ts$/,
  /^apps\/web\/src\/routeTree\.gen\.ts$/,
  /^packages\/shared\/src\/route-moves\.ts$/,
];

/**
 * Pfad für die Shell in einfachen Anführungszeichen: Routen wie `kunden/$id/…` darf die Shell nicht
 * ersetzen, sonst prüfen Biome und Vitest die Datei still nicht.
 */
export function quoted(file) {
  return `'${file.replaceAll("'", "'\\''")}'`;
}
