// Offline login for the two built-in operator accounts (navid / matin).
//
// The APK runs the static web build with no Express server, so
// POST /api/auth/login is unreachable on the phone. This module verifies
// those two accounts locally in the browser using the SAME salted scrypt
// hashes as server.ts DEFAULT_ACCOUNTS (copied verbatim — no plaintext
// passwords are stored here, and no account or password was changed).
// Locally registered Gmail accounts are handled separately by
// verifyLocalAccountLogin() in projectStorage.ts.
import { scrypt } from 'scrypt-js';

interface BuiltinAccount {
  username: string;
  salt: string;
  hashHex: string;
  isVip: boolean;
}

const BUILTIN_ACCOUNTS: BuiltinAccount[] = [
  {
    username: 'navid',
    salt: 'c0fdb07d898f3d2e7e7ceed6cadf1c08',
    hashHex:
      'de52666e3b21593e251c1c269f97dabb482c62c44a52d00adffee1776ea44acf95518590d2b3f67a6194521a855c109faa20c76b7d1772c28f072742d6bf918b',
    isVip: true,
  },
  {
    username: 'matin',
    salt: '7281670b9e8b079af699b11c1f9d6bf7',
    hashHex:
      'dc9144ff3bc18cc1a2896c87fa64439f3b7716005d4ff15072e7f2b76a750cebf216a5cd5fa93db35192e102529bf70daec99c4d29fda58ef39dc6c1b6eb79f8',
    isVip: true,
  },
];

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Node crypto.scryptSync(password, salt, 64) defaults: N=16384, r=8, p=1. */
export async function verifyBuiltinAccountLogin(
  rawUsername: string,
  password: string
): Promise<{ username: string; isVip: boolean } | null> {
  const normalized = rawUsername.trim().toLowerCase();
  const account = BUILTIN_ACCOUNTS.find((a) => a.username === normalized);
  if (!account || !password) return null;

  const derived = await scrypt(
    new TextEncoder().encode(password),
    hexToBytes(account.salt),
    16384,
    8,
    1,
    64
  );
  const expected = hexToBytes(account.hashHex);
  if (derived.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < derived.length; i++) {
    diff |= derived[i] ^ expected[i];
  }
  if (diff !== 0) return null;
  return { username: account.username, isVip: account.isVip };
}
