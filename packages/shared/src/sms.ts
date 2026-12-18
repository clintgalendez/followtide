// GSM 03.38 basic character set. Characters in the extension table take two units.
const gsmBasic = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
);
const gsmExtension = new Set('^{}\\[~]|€\f');

export interface SmsEstimate {
  encoding: 'GSM-7' | 'UCS-2';
  /** Encoding units used: GSM-7 septets or UTF-16 code units. */
  units: number;
  segments: number;
  /** Units that fit in each segment at this length. */
  unitsPerSegment: number;
}

/**
 * Estimates how many SMS segments a message needs. Carriers bill per segment, and one character
 * outside GSM-7 (an emoji, a curly quote) switches the whole message to UCS-2, cutting each
 * segment from 160 to 70 characters.
 */
export function estimateSms(text: string): SmsEstimate {
  let units = 0;
  let gsm = true;
  for (const char of text) {
    if (gsmBasic.has(char)) units += 1;
    else if (gsmExtension.has(char)) units += 2;
    else {
      gsm = false;
      break;
    }
  }
  if (!gsm) units = text.length;

  const [single, multi] = gsm ? [160, 153] : [70, 67];
  const segments = units === 0 ? 0 : units <= single ? 1 : Math.ceil(units / multi);
  return {
    encoding: gsm ? 'GSM-7' : 'UCS-2',
    units,
    segments,
    unitsPerSegment: segments > 1 ? multi : single,
  };
}
