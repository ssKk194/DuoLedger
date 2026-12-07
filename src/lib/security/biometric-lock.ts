/**
 * Browser WebAuthn Platform Biometric Lock (Face ID, Touch ID, Fingerprint).
 * Uses real PublicKeyCredential userVerification ("required") on the device.
 */

const STORAGE_PREFIX = "duoledger_biometric_v1_";

interface StoredBiometricConfig {
  enabled: boolean;
  credentialIdBase64: string;
  enrolledAt: string;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + "=".repeat(padLen);
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    typeof window.PublicKeyCredential === "undefined" ||
    typeof navigator.credentials === "undefined"
  ) {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function getBiometricConfig(userId: string): StoredBiometricConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredBiometricConfig;
    return parsed?.enabled && parsed?.credentialIdBase64 ? parsed : null;
  } catch {
    return null;
  }
}

export function disableBiometricLock(userId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(`${STORAGE_PREFIX}${userId}`);
}

export async function enrollBiometricLock(params: {
  userId: string;
  userEmail: string;
  displayName: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const available = await isPlatformBiometricAvailable();
  if (!available) {
    return {
      ok: false,
      error:
        "Platform biometrics (Touch ID / Face ID / Fingerprint) are not available on this browser or non-HTTPS origin.",
    };
  }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userIdBytes = new TextEncoder().encode(params.userId);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: "DuoLedger",
          id: window.location.hostname,
        },
        user: {
          id: userIdBytes,
          name: params.userEmail,
          displayName: params.displayName || params.userEmail,
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 }, // ES256
          { type: "public-key", alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          residentKey: "preferred",
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: "Biometric enrollment was cancelled." };
    }

    const config: StoredBiometricConfig = {
      enabled: true,
      credentialIdBase64: bufferToBase64Url(credential.rawId),
      enrolledAt: new Date().toISOString(),
    };

    window.localStorage.setItem(
      `${STORAGE_PREFIX}${params.userId}`,
      JSON.stringify(config)
    );

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Biometric enrollment failed or was cancelled.",
    };
  }
}

export async function verifyBiometricUnlock(
  userId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const config = getBiometricConfig(userId);
  if (!config) {
    return { ok: true };
  }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            type: "public-key",
            id: base64UrlToUint8Array(config.credentialIdBase64),
          },
        ],
        userVerification: "required",
        timeout: 60000,
      },
    });

    if (!assertion) {
      return { ok: false, error: "Verification cancelled." };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Biometric verification failed. Try again.",
    };
  }
}
