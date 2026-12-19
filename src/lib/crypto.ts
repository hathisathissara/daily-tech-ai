import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";

function deriveKey(secret: string): Buffer {
  // Derive a consistent 32-byte key using SHA-256
  return crypto.createHash("sha256").update(secret).digest();
}

function getKey(): Buffer {
  const rawKey = process.env.ENCRYPTION_KEY;
  if (!rawKey || rawKey.length < 16) {
    throw new Error(
      "ENCRYPTION_KEY must be configured and at least 16 characters long."
    );
  }
  return deriveKey(rawKey);
}

function encryptWithKey(plainText: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

function decryptWithKey(cipherPayload: string, key: Buffer): string {
  const payload = cipherPayload.startsWith("v1:")
    ? cipherPayload.slice(3)
    : cipherPayload;
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted payload format.");
  }

  const [ivHex, authTagHex, encryptedHex] = parts;
  if (!ivHex || !authTagHex || !encryptedHex) {
    throw new Error("Invalid encrypted payload format.");
  }
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const encrypted = Buffer.from(encryptedHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

/** Existing helper used for Facebook Page access tokens (ENCRYPTION_KEY). */
export function encryptText(plainText: string): string {
  return encryptWithKey(plainText, getKey());
}

/** Existing helper used for Facebook Page access tokens (ENCRYPTION_KEY). */
export function decryptText(cipherPayload: string): string {
  return decryptWithKey(cipherPayload, getKey());
}

// Dedicated encryption for AI provider API keys. This intentionally uses
// TOKEN_ENCRYPTION_KEY instead of ENCRYPTION_KEY so provider keys are isolated
// from Facebook token encryption.
function getTokenEncryptionKey(): Buffer {
  const rawKey = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  if (!rawKey || rawKey.length < 16) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY must be configured and at least 16 characters long."
    );
  }
  return deriveKey(rawKey);
}

export function isTokenEncryptionConfigured(): boolean {
  const rawKey = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  return Boolean(rawKey && rawKey.length >= 16);
}

export function encryptTokenSecret(plainText: string): string {
  return `v1:${encryptWithKey(plainText, getTokenEncryptionKey())}`;
}

export function decryptTokenSecret(cipherPayload: string): string {
  return decryptWithKey(cipherPayload, getTokenEncryptionKey());
}
