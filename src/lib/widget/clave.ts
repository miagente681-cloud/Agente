import { createHash, randomBytes } from "node:crypto";

/**
 * La clave personal del widget del teléfono. Es larga y al azar (256 bits),
 * así que alcanza con guardar su SHA-256: no se puede adivinar ni sacar del hash.
 */

const PREFIJO = "mag_";
const FORMATO = /^mag_[A-Za-z0-9_-]{43}$/;

export function nuevaClave(): string {
  return PREFIJO + randomBytes(32).toString("base64url");
}

export function hashDeClave(clave: string): string {
  return createHash("sha256").update(clave).digest("hex");
}

/** La clave de la cabecera «Authorization: Bearer …», o null si no hay o no tiene la forma. */
export function leerClave(cabecera: string | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec((cabecera ?? "").trim());
  return m && FORMATO.test(m[1]) ? m[1] : null;
}
