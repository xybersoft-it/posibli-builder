import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { b64urlEncode, type LicensePayload } from "../../../posibli-integration/shared/license";

export const DAY = 86_400;
export const IAT = 1_800_000_000;
export const EXP = IAT + 365 * DAY;

export const basePayload: LicensePayload = {
  v: 1, kid: "t1", lid: "PSBL-7K2M-Q9XD", tid: "tenant-1", name: "Juland Enterprises",
  plan: "premium", fo: { enabled: ["job_orders"], disabled: [] }, bul: null, seats: 2,
  iat: IAT, exp: EXP, grace: 7,
};

/** A throwaway Ed25519 pair. Tests inject the public half; production keys are never touched. */
export function testKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    privateKey,
    publicKeys: { t1: publicKey.export({ type: "spki", format: "der" }).toString("base64") },
  };
}

export function makeToken(payload: unknown, privateKey: KeyObject, prefix = "POSIBLI1"): string {
  const part = b64urlEncode(JSON.stringify(payload));
  const signature = sign(null, Buffer.from(`${prefix}.${part}`, "utf8"), privateKey);
  return `${prefix}.${part}.${b64urlEncode(signature)}`;
}
