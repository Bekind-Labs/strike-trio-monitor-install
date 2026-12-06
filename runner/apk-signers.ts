// Whose key signed an APK (#200039770), read the way Android reads it: the APK Signing Block that sits just before
// the zip's central directory holds one block per signature scheme (v2, v3, v3.1), each a list of signers whose
// signed data carries their certificates. The runner checks these against the release certificate before it
// installs the R1 panel app, so it needs no Android build-tools on the Mac. Android itself checks that each
// signature matches its certificate when it installs — this only tells whose certificates they are.
import { createHash } from "node:crypto";

const EOCD_MAGIC = 0x06054b50;
const EOCD_SIZE = 22;
const MAX_COMMENT = 0xffff;
const BLOCK_MAGIC = "APK Sig Block 42";
// v2, v3 and v3.1 — every scheme Android may verify the app with, so a second key in any of them is seen.
const SCHEMES = new Set([0x7109871a, 0xf05368c0, 0x1b93ad61]);

class Malformed extends Error {}

// A cursor over a slice of the APK that refuses to read past its end.
// (Plain fields, not parameter properties: the runner runs under Node's type stripping.)
class Reader {
  private readonly bytes: Buffer;
  private at: number;
  private readonly end: number;
  constructor(bytes: Buffer, at: number, end: number) {
    this.bytes = bytes;
    this.at = at;
    this.end = end;
  }
  get left() {
    return this.end - this.at;
  }
  u32(): number {
    if (this.left < 4) throw new Malformed();
    const value = this.bytes.readUInt32LE(this.at);
    this.at += 4;
    return value;
  }
  u64(): number {
    if (this.left < 8) throw new Malformed();
    const value = this.bytes.readBigUInt64LE(this.at);
    this.at += 8;
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Malformed();
    return Number(value);
  }
  take(length: number): Reader {
    if (length < 0 || length > this.left) throw new Malformed();
    const part = new Reader(this.bytes, this.at, this.at + length);
    this.at += length;
    return part;
  }
  // A uint32-length-prefixed value, as every field of a signature scheme block is.
  prefixed(): Reader {
    return this.take(this.u32());
  }
  rest(): Buffer {
    return this.bytes.subarray(this.at, this.end);
  }
}

function centralDirectoryOffset(apk: Buffer): number {
  const lowest = Math.max(0, apk.length - EOCD_SIZE - MAX_COMMENT);
  for (let at = apk.length - EOCD_SIZE; at >= lowest; at--) {
    if (apk.readUInt32LE(at) === EOCD_MAGIC) return apk.readUInt32LE(at + 16);
  }
  throw new Malformed();
}

// The id-value pairs of the APK Signing Block; none when the APK has no such block (v1 only, or not signed).
function signingBlockPairs(apk: Buffer): Reader | null {
  const cd = centralDirectoryOffset(apk);
  if (cd < 24 || cd > apk.length || apk.toString("latin1", cd - 16, cd) !== BLOCK_MAGIC) return null;
  const size = new Reader(apk, cd - 24, cd).u64();
  const start = cd - size - 8;
  if (start < 0 || new Reader(apk, start, cd).u64() !== size) throw new Malformed();
  return new Reader(apk, start + 8, cd - 24);
}

// The SHA-256 (lowercase hex) of each signer's own certificate — the first of its list — in every v2/v3/v3.1 block,
// in the order they appear. Empty for anything that is not an APK with a signing block.
export function signerCertificates(apk: Uint8Array): string[] {
  const bytes = Buffer.from(apk.buffer, apk.byteOffset, apk.byteLength);
  try {
    if (bytes.length < EOCD_SIZE) return [];
    const pairs = signingBlockPairs(bytes);
    if (!pairs) return [];
    const found: string[] = [];
    while (pairs.left > 0) {
      const pair = pairs.take(pairs.u64());
      if (!SCHEMES.has(pair.u32())) continue;
      const signers = pair.prefixed();
      while (signers.left > 0) {
        const signedData = signers.prefixed().prefixed();
        signedData.prefixed(); // digests
        const certificates = signedData.prefixed();
        found.push(createHash("sha256").update(certificates.prefixed().rest()).digest("hex"));
      }
    }
    return found;
  } catch (error) {
    if (error instanceof Malformed) return [];
    throw error;
  }
}
