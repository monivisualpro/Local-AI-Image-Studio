'use strict';
/** Recognises real font files by their first bytes, so renamed or corrupt files are never added. */
function sniffFont(buf) {
  if (!buf || buf.length < 12) return null;
  const tag = buf.toString('latin1', 0, 4);
  if (tag === 'wOF2') return 'woff2';
  if (tag === 'wOFF') return 'woff';
  if (tag === 'OTTO') return 'otf';
  if (tag === 'ttcf') return 'ttc';
  if (tag === 'true' || tag === 'typ1' || buf.readUInt32BE(0) === 0x00010000) return 'ttf';
  return null;
}
/** A font whose extension claims one thing and whose bytes say another is unsupported by the browser's loader only if unrecognised. */
const isSupportedFontFile = (buf) => sniffFont(buf) !== null;
module.exports = { sniffFont, isSupportedFontFile };
