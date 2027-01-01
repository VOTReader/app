/* A file's bytes without its carriage returns: a Windows checkout and a Linux one then hash the same. */

/** @param {Buffer} bytes @returns {Buffer} */
export function withoutCr(bytes) {
  let at = bytes.indexOf(0x0d);
  if (at === -1) return bytes;
  const parts = [];
  let from = 0;
  for (; at !== -1; at = bytes.indexOf(0x0d, from)) { if (at > from) parts.push(bytes.subarray(from, at)); from = at + 1; }
  parts.push(bytes.subarray(from));
  return Buffer.concat(parts);
}
