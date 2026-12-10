// Offline login for the two built-in operator accounts (navid / matin).
//
// The APK runs the static web build with no Express server, so
// POST /api/auth/login is unreachable on the phone. This module verifies
// those two accounts locally in the browser with scrypt-js.
//
// IMPORTANT — two different salt encodings exist in this codebase, and
// they produce DIFFERENT hashes from the same password:
//   - server.ts / server/app.ts (Node): crypto.scryptSync(password, salt, 64)
//     where `salt` is the hex STRING (UTF-8 bytes of the hex characters).
//   - this module (scrypt-js): the salt is the RAW BYTES of the hex string.
// The hashHex values below are the RAW-BYTES-scheme hashes, verified
// against scrypt-js (N=16384, r=8, p=1, dkLen=64). Do NOT copy the
// server hashes here — they will not verify. No plaintext password is
// stored here, and no account or password was changed.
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
      '407a59b82f3920426e4a5059f1a19658fabcb6ef40c64a6c4ff285d55535277d44809b993445be3d5dc4c627efedd4cb7428ae45572f1e2634bdd98190d0bd5d',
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

/** scrypt-js with raw-bytes salt: N=16384, r=8, p=1, dkLen=64. */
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
