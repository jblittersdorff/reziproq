import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { StoredCredential } from '../../common/database.module.js';
import { env } from '../../config/env.js';

// E-K2-14 (K2-d.5): Reziproq prüft den Passkey eines Links selbst (WebAuthn, SimpleWebAuthn, MIT).
// Relying Party ist die Adresse der App; ein Passkey gehört genau einem Link (userID = Link).

export function relyingParty() {
  const url = new URL(env.WEB_APP_URL);
  return { id: url.hostname, origin: url.origin, name: 'Reziproq' };
}

const bytesOfUuid = (id: string) => new Uint8Array(Buffer.from(id.replaceAll('-', ''), 'hex'));

export function registrationOptions(link: {
  id: string;
  name: string;
  email: string;
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const party = relyingParty();
  return generateRegistrationOptions({
    rpName: party.name,
    rpID: party.id,
    userID: bytesOfUuid(link.id),
    userName: link.email,
    userDisplayName: link.name,
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'discouraged', userVerification: 'preferred' },
  });
}

/** Geprüfter neuer Passkey; null, wenn die Antwort des Geräts nicht zur Challenge passt */
export async function verifyRegistration(
  response: Record<string, unknown>,
  challenge: string,
): Promise<StoredCredential | null> {
  const party = relyingParty();
  try {
    const result = await verifyRegistrationResponse({
      response: response as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge,
      expectedOrigin: party.origin,
      expectedRPID: party.id,
      requireUserVerification: false,
    });
    if (!result.verified) return null;
    const { credential } = result.registrationInfo;
    return {
      id: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      transports: credential.transports ?? [],
    };
  } catch {
    return null;
  }
}

export function authenticationOptions(
  credentials: StoredCredential[],
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return generateAuthenticationOptions({
    rpID: relyingParty().id,
    allowCredentials: credentials.map((credential) => ({
      id: credential.id,
      transports: credential.transports,
    })),
    userVerification: 'preferred',
  });
}

/** Neuer Zähler des Passkeys, wenn die Anmeldung stimmt; sonst null */
export async function verifyAuthentication(
  response: Record<string, unknown>,
  challenge: string,
  credential: StoredCredential,
): Promise<number | null> {
  const party = relyingParty();
  try {
    const result = await verifyAuthenticationResponse({
      response: response as unknown as AuthenticationResponseJSON,
      expectedChallenge: challenge,
      expectedOrigin: party.origin,
      expectedRPID: party.id,
      credential: {
        id: credential.id,
        publicKey: new Uint8Array(Buffer.from(credential.publicKey, 'base64url')),
        counter: Number(credential.counter),
        transports: credential.transports as AuthenticatorTransport[],
      },
      requireUserVerification: false,
    });
    return result.verified ? result.authenticationInfo.newCounter : null;
  } catch {
    return null;
  }
}

type AuthenticatorTransport = NonNullable<
  Parameters<typeof verifyAuthenticationResponse>[0]['credential']['transports']
>[number];
