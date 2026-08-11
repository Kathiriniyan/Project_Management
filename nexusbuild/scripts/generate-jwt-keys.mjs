#!/usr/bin/env node
// Generates an RS256 keypair for access-token signing and prints the two
// env vars to paste into apps/api/.env. Run: pnpm gen:keys
import { generateKeyPairSync } from "node:crypto";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const privB64 = Buffer.from(privateKey).toString("base64");
const pubB64 = Buffer.from(publicKey).toString("base64");

console.log("JWT_PRIVATE_KEY_BASE64=" + privB64);
console.log("JWT_PUBLIC_KEY_BASE64=" + pubB64);
