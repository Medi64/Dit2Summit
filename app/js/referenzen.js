// Referenzen der Gegenstationen bei S2S und P2P, passend zum Rufzeichen. Die Nummern sind erfunden,
// den Gipfel oder Park muss es also nicht geben.

// SOTA: Verband und Regionen. Länder ohne Eintrag rufen nicht als S2S.
const SUMMITS = [
  [/^HB9/, 'HB', 'BE VS GR TI UR LU SZ GL SG VD FR'],
  [/^D[A-R]\d/, 'DL', 'AL AM BG CG EW KW MF WS'],
  [/^OE\d/, 'OE', 'TI VB SB OO ST KT NO'],
  [/^F\d/, 'F', 'AB AM CR JU PE PO VO'],
  [/^GM\d/, 'GM', 'WS SS ES CS NS SI'],
  [/^GW\d/, 'GW', 'NW MW SW'],
  [/^[GM]\d/, 'G', 'LD NP SP SC WB SE CE TW'],
  [/^I[A-Z]?\d/, 'I', 'LO PM VE LG TO FV AA'],
  [/^EA1/, 'EA1', 'LE AT'], [/^EA2/, 'EA2', 'HU NV'], [/^EA3/, 'EA3', 'BC GI LL'], [/^EA4/, 'EA4', 'MD TO'], [/^EA7/, 'EA7', 'GR MA'],
  [/^CT\d/, 'CT', 'MN BA TM'],
  [/^ON\d/, 'ON', 'ON'],
  [/^LX\d/, 'LX', 'LX'],
  [/^LA\d/, 'LA', 'BU TM ST NL'],
  [/^S[PQ]\d/, 'SP', 'BZ TA SS BN'],
  [/^OK\d/, 'OK', 'LI KR ZL MO JC US KA'],
  [/^OM\d/, 'OM', 'ZA BB TN PO KO TR'],
  [/^HA\d/, 'HA', 'KM KD DD'],
  [/^S5\d/, 'S5', 'JA KA TK BI'],
  [/^YO\d/, 'YO', 'EC MC WC'],
];
const SMALL = /^(ON|LX)$/; // wenige Gipfel, darum kleine Nummern

// POTA: Ländercode aus zwei Buchstaben
const PARKS = [
  [/^HB/, 'CH'], [/^D[A-R]\d/, 'DE'], [/^OE/, 'AT'], [/^F\d/, 'FR'], [/^(G|GM|GW|M)\d/, 'GB'], [/^EI/, 'IE'], [/^I[A-Z]?\d/, 'IT'], [/^EA/, 'ES'],
  [/^CT/, 'PT'], [/^ON/, 'BE'], [/^PA/, 'NL'], [/^LX/, 'LU'], [/^OZ/, 'DK'], [/^SM/, 'SE'], [/^LA/, 'NO'], [/^OH/, 'FI'], [/^S[PQ]/, 'PL'],
  [/^OK/, 'CZ'], [/^OM/, 'SK'], [/^HA/, 'HU'], [/^S5/, 'SI'], [/^9A/, 'HR'], [/^E7/, 'BA'], [/^YU/, 'RS'], [/^YO/, 'RO'], [/^LZ/, 'BG'], [/^SV/, 'GR'],
  [/^ES/, 'EE'], [/^YL/, 'LV'], [/^LY/, 'LT'], [/^(K|W|N|KD)\d/, 'US'], [/^VE/, 'CA'], [/^JA/, 'JP'], [/^VK/, 'AU'], [/^ZL/, 'NZ'], [/^PY/, 'BR'],
  [/^LU/, 'AR'], [/^ZS/, 'ZA'], [/^4X/, 'IL'],
];

/** Referenz im richtigen Format, null, wenn es zu diesem Rufzeichen keine gibt */
export function referenceFor(call, program, random = Math.random) {
  const number = (most, digits) => String(1 + Math.floor(random() * most)).padStart(digits, '0');
  if (program === 'POTA') {
    const code = PARKS.find(([prefix]) => prefix.test(call))?.[1];
    return code ? `${code}-${number(code === 'US' ? 9999 : 400, 4)}` : null;
  }
  const found = SUMMITS.find(([prefix]) => prefix.test(call));
  if (!found) return null;
  const regions = found[2].split(' ');
  return `${found[1]}/${regions[Math.floor(random() * regions.length)]}-${number(SMALL.test(found[1]) ? 15 : 120, 3)}`;
}

/** Einheitliche Schreibweise fürs Log: «hb/be 105» und «HB/BE105» werden zu «HB/BE-105» */
export function plainReference(text) {
  const t = text.toUpperCase().replace(/[\s-]/g, '');
  return t.replace(/^([A-Z0-9]{1,4}\/[A-Z]{2})(\d{3})$/, '$1-$2').replace(/^([A-Z]{2})(\d{4,5})$/, '$1-$2');
}

/** So wird sie gegeben: ohne Bindestrich */
export const spokenReference = (ref) => ref.replace('-', ' ');
