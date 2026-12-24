import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes
} from "node:crypto";

function getKey() {
  const key = process.env.LINKEDIN_TOKEN_ENCRYPTION_KEY;

  if (!key || !/^[a-fA-F0-9]{64}$/.test(key)) {
    throw new Error("Invalid encryption key");
  }

  return Buffer.from(key, "hex");
}

export function encryptToken(token: string): string {
  const iv = randomBytes(12);

  const cipher = createCipheriv(
    "aes-256-gcm", getKey(), iv
  );

  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final()
  ]);

  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    encrypted.toString("hex")
  ].join(":");
}

export function decryptToken(value: string): string {
  const [iv, tag, encrypted] = value.split(":");

  const decipher = createDecipheriv(
    "aes-256-gcm",
    getKey(),
    Buffer.from(iv, "hex")
  );

  decipher.setAuthTag(Buffer.from(tag, "hex"));

  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "hex")),
    decipher.final()
  ]).toString("utf8");
}
