import { z } from 'zod';

// KA-01 Sprache (K7-e, Vorlage K7-Sprache-Mobil): Halten zum Sprechen, nur mobil (E-K7-3). Fragen
// wie in Frag (dieselben Antworten, auch vorgelesen), „Was steht heute an?“ aus Heute, keine
// Freigaben: Reziproq lehnt ab und legt die Mappe nach oben. Die Abschrift lebt nur bis zur Antwort
// (T7-11); gespeichert wird allein die Aktion (`channel_action`) ohne Text.

export const voiceIntents = ['heute', 'freigabe', 'frag'] as const;
export type VoiceIntent = (typeof voiceIntents)[number];

const release =
  /\b(frei(geben|gabe|gibst)?|gib\b.*\bfrei|bestätig\w*|unterschreib\w*|send\w*|schick\w*|nimm\b.*\ban|annehmen|zusagen|approve|release|confirm)\b/i;
const today =
  /\b(heute|today)\b.*\b(an|anstehen|ansteht|los|wichtig|dran|ahead)\b|\bwas steht\b|\bwhat'?s on\b/i;

/** Absicht einer Sprachanfrage: Freigaben gehen nie, „heute“ aus Heute, sonst wie Frag */
export function voiceIntentOf(text: string): VoiceIntent {
  if (release.test(text)) return 'freigabe';
  if (today.test(text)) return 'heute';
  return 'frag';
}

export const voiceRequestSchema = z.object({ text: z.string().trim().min(1).max(500) }).strict();
export type VoiceRequest = z.infer<typeof voiceRequestSchema>;

const topic = z.object({ title: z.string(), href: z.string().nullable() });

/** Antwort der Sprache; die Oberfläche spricht sie in der Sprache der Person */
export const voiceReplySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('heute'), topics: z.array(topic) }),
  /** Freigaben gehen nicht per Sprache; die Mappe liegt jetzt oben in Heute (null ohne Mappe) */
  z.object({ kind: z.literal('freigabe'), folder: topic.nullable() }),
  /** Die Oberfläche fragt Frag mit demselben Text und liest die Antwort vor */
  z.object({ kind: z.literal('frag') }),
]);
export type VoiceReply = z.infer<typeof voiceReplySchema>;
