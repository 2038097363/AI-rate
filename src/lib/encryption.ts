import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";

function getEncryptionKey() {
  const configuredKey = process.env.ENCRYPTION_KEY;

  if (!configuredKey) {
    throw new Error("ENCRYPTION_KEY is required.");
  }

  const base64Key = Buffer.from(configuredKey, "base64");
  const utf8Key = Buffer.from(configuredKey, "utf8");
  const key = base64Key.length === 32 ? base64Key : utf8Key;

  if (key.length !== 32) {
    throw new Error("ENCRYPTION_KEY must resolve to exactly 32 bytes.");
  }

  return key;
}

export function encryptSecret(secret: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(secret.trim(), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString("base64"),
    tag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptSecret(payload: string) {
  const [version, ivRaw, tagRaw, encryptedRaw] = payload.split(":");

  if (version !== VERSION || !ivRaw || !tagRaw || !encryptedRaw) {
    throw new Error("Unsupported encrypted secret format.");
  }

  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    getEncryptionKey(),
    Buffer.from(ivRaw, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagRaw, "base64"));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedRaw, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export function makeKeyHint(secret: string) {
  const trimmed = secret.trim();

  if (trimmed.length <= 8) {
    return "已保存";
  }

  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}
