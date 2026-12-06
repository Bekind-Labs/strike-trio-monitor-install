// A minimal APK as Android reads its signature: [entries][APK Signing Block][central directory][end of central
// directory]. Only the parts the reader walks are real; a signer's digests, signature and key are left empty.
export const V2 = 0x7109871a;
export const V3 = 0xf05368c0;
export const V31 = 0x1b93ad61;
export const PADDING = 0x42726577; // the alignment pair apksigner adds; not a signature

export const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u64 = (n: number) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};
const lp = (...parts: Buffer[]) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length), body]);
};

// One signer of a v2/v3 block: signed data = digests, certificates (, then v3's sdk range), and attributes.
const signer = (certs: Buffer[]) => lp(lp(lp(), lp(...certs.map((cert) => lp(cert))), lp()), lp(), lp());
export const scheme = (signers: Buffer[][]) => lp(...signers.map(signer));

export const ENTRIES = Buffer.from("PK\x03\x04 entries");

export function apk(pairs: [number, Buffer][]): Buffer {
  const entries = ENTRIES;
  const body = Buffer.concat(pairs.map(([id, value]) => Buffer.concat([u64(value.length + 4), u32(id), value])));
  const size = body.length + 8 + 16;
  const block = Buffer.concat([u64(size), body, u64(size), Buffer.from("APK Sig Block 42")]);
  const centralDir = Buffer.from("PK\x01\x02 central directory");
  const cdOffset = entries.length + block.length;
  const eocd = Buffer.concat([u32(0x06054b50), Buffer.alloc(12), u32(cdOffset), Buffer.alloc(2)]);
  eocd.writeUInt32LE(centralDir.length, 12);
  return Buffer.concat([entries, block, centralDir, eocd]);
}


// An APK signed (v2 and v3) with this one certificate.
export const signedWith = (cert: Buffer) => apk([[PADDING, Buffer.alloc(12)], [V2, scheme([[cert]])], [V3, scheme([[cert]])]]);
