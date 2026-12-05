/**
 * COUNTRIES — ISO 3166-1 alpha-2 CODES AND DIALLING PREFIXES
 * ==========================================================
 *
 * Two facts per country, and only two, because only two are facts:
 *
 *   · the ISO code, which is what `students.nationality` stores and what the
 *     database CHECK (`~ '^[A-Z]{2}$'`) accepts
 *   · the E.164 dialling prefix
 *
 * THE NAMES ARE NOT HERE, AND THAT IS THE POINT
 *
 * A country's name in English, French, Arabic and Russian is not data this
 * project should own. Four hand-written translations of ~250 names is a
 * thousand strings to review, to keep in step with i18n parity, and to get
 * wrong — and the platform already knows them. `Intl.DisplayNames` resolves
 * `MA` to "Morocco", "Maroc", "المغرب" and "Марокко" from the runtime's own
 * CLDR data, correctly and for free.
 *
 * So this file is codes; `countryName()` is the lookup; the locale files stay
 * out of it entirely.
 *
 * ON SHARED PREFIXES
 *
 * +1 covers the US, Canada and much of the Caribbean; +7 covers Russia and
 * Kazakhstan. The picker is keyed by ISO code rather than by prefix, so those
 * are distinct entries that happen to dial the same digits — which is what a
 * student expects to see when they look for their own country.
 */

export type Country = {
  /** ISO 3166-1 alpha-2. Uppercase, exactly what the database stores. */
  code: string;
  /** E.164 prefix without the leading `+`. */
  dial: string;
};

export const COUNTRIES: readonly Country[] = [
  { code: 'AF', dial: '93' }, { code: 'AL', dial: '355' }, { code: 'DZ', dial: '213' },
  { code: 'AD', dial: '376' }, { code: 'AO', dial: '244' }, { code: 'AG', dial: '1' },
  { code: 'AR', dial: '54' }, { code: 'AM', dial: '374' }, { code: 'AU', dial: '61' },
  { code: 'AT', dial: '43' }, { code: 'AZ', dial: '994' }, { code: 'BS', dial: '1' },
  { code: 'BH', dial: '973' }, { code: 'BD', dial: '880' }, { code: 'BB', dial: '1' },
  { code: 'BY', dial: '375' }, { code: 'BE', dial: '32' }, { code: 'BZ', dial: '501' },
  { code: 'BJ', dial: '229' }, { code: 'BT', dial: '975' }, { code: 'BO', dial: '591' },
  { code: 'BA', dial: '387' }, { code: 'BW', dial: '267' }, { code: 'BR', dial: '55' },
  { code: 'BN', dial: '673' }, { code: 'BG', dial: '359' }, { code: 'BF', dial: '226' },
  { code: 'BI', dial: '257' }, { code: 'KH', dial: '855' }, { code: 'CM', dial: '237' },
  { code: 'CA', dial: '1' }, { code: 'CV', dial: '238' }, { code: 'CF', dial: '236' },
  { code: 'TD', dial: '235' }, { code: 'CL', dial: '56' }, { code: 'CN', dial: '86' },
  { code: 'CO', dial: '57' }, { code: 'KM', dial: '269' }, { code: 'CG', dial: '242' },
  { code: 'CD', dial: '243' }, { code: 'CR', dial: '506' }, { code: 'CI', dial: '225' },
  { code: 'HR', dial: '385' }, { code: 'CU', dial: '53' }, { code: 'CY', dial: '357' },
  { code: 'CZ', dial: '420' }, { code: 'DK', dial: '45' }, { code: 'DJ', dial: '253' },
  { code: 'DM', dial: '1' }, { code: 'DO', dial: '1' }, { code: 'EC', dial: '593' },
  { code: 'EG', dial: '20' }, { code: 'SV', dial: '503' }, { code: 'GQ', dial: '240' },
  { code: 'ER', dial: '291' }, { code: 'EE', dial: '372' }, { code: 'SZ', dial: '268' },
  { code: 'ET', dial: '251' }, { code: 'FJ', dial: '679' }, { code: 'FI', dial: '358' },
  { code: 'FR', dial: '33' }, { code: 'GA', dial: '241' }, { code: 'GM', dial: '220' },
  { code: 'GE', dial: '995' }, { code: 'DE', dial: '49' }, { code: 'GH', dial: '233' },
  { code: 'GR', dial: '30' }, { code: 'GD', dial: '1' }, { code: 'GT', dial: '502' },
  { code: 'GN', dial: '224' }, { code: 'GW', dial: '245' }, { code: 'GY', dial: '592' },
  { code: 'HT', dial: '509' }, { code: 'HN', dial: '504' }, { code: 'HK', dial: '852' },
  { code: 'HU', dial: '36' }, { code: 'IS', dial: '354' }, { code: 'IN', dial: '91' },
  { code: 'ID', dial: '62' }, { code: 'IR', dial: '98' }, { code: 'IQ', dial: '964' },
  { code: 'IE', dial: '353' }, { code: 'IL', dial: '972' }, { code: 'IT', dial: '39' },
  { code: 'JM', dial: '1' }, { code: 'JP', dial: '81' }, { code: 'JO', dial: '962' },
  { code: 'KZ', dial: '7' }, { code: 'KE', dial: '254' }, { code: 'KI', dial: '686' },
  { code: 'KW', dial: '965' }, { code: 'KG', dial: '996' }, { code: 'LA', dial: '856' },
  { code: 'LV', dial: '371' }, { code: 'LB', dial: '961' }, { code: 'LS', dial: '266' },
  { code: 'LR', dial: '231' }, { code: 'LY', dial: '218' }, { code: 'LI', dial: '423' },
  { code: 'LT', dial: '370' }, { code: 'LU', dial: '352' }, { code: 'MO', dial: '853' },
  { code: 'MG', dial: '261' }, { code: 'MW', dial: '265' }, { code: 'MY', dial: '60' },
  { code: 'MV', dial: '960' }, { code: 'ML', dial: '223' }, { code: 'MT', dial: '356' },
  { code: 'MH', dial: '692' }, { code: 'MR', dial: '222' }, { code: 'MU', dial: '230' },
  { code: 'MX', dial: '52' }, { code: 'FM', dial: '691' }, { code: 'MD', dial: '373' },
  { code: 'MC', dial: '377' }, { code: 'MN', dial: '976' }, { code: 'ME', dial: '382' },
  { code: 'MA', dial: '212' }, { code: 'MZ', dial: '258' }, { code: 'MM', dial: '95' },
  { code: 'NA', dial: '264' }, { code: 'NR', dial: '674' }, { code: 'NP', dial: '977' },
  { code: 'NL', dial: '31' }, { code: 'NZ', dial: '64' }, { code: 'NI', dial: '505' },
  { code: 'NE', dial: '227' }, { code: 'NG', dial: '234' }, { code: 'KP', dial: '850' },
  { code: 'MK', dial: '389' }, { code: 'NO', dial: '47' }, { code: 'OM', dial: '968' },
  { code: 'PK', dial: '92' }, { code: 'PW', dial: '680' }, { code: 'PS', dial: '970' },
  { code: 'PA', dial: '507' }, { code: 'PG', dial: '675' }, { code: 'PY', dial: '595' },
  { code: 'PE', dial: '51' }, { code: 'PH', dial: '63' }, { code: 'PL', dial: '48' },
  { code: 'PT', dial: '351' }, { code: 'QA', dial: '974' }, { code: 'RO', dial: '40' },
  { code: 'RU', dial: '7' }, { code: 'RW', dial: '250' }, { code: 'KN', dial: '1' },
  { code: 'LC', dial: '1' }, { code: 'VC', dial: '1' }, { code: 'WS', dial: '685' },
  { code: 'SM', dial: '378' }, { code: 'ST', dial: '239' }, { code: 'SA', dial: '966' },
  { code: 'SN', dial: '221' }, { code: 'RS', dial: '381' }, { code: 'SC', dial: '248' },
  { code: 'SL', dial: '232' }, { code: 'SG', dial: '65' }, { code: 'SK', dial: '421' },
  { code: 'SI', dial: '386' }, { code: 'SB', dial: '677' }, { code: 'SO', dial: '252' },
  { code: 'ZA', dial: '27' }, { code: 'KR', dial: '82' }, { code: 'SS', dial: '211' },
  { code: 'ES', dial: '34' }, { code: 'LK', dial: '94' }, { code: 'SD', dial: '249' },
  { code: 'SR', dial: '597' }, { code: 'SE', dial: '46' }, { code: 'CH', dial: '41' },
  { code: 'SY', dial: '963' }, { code: 'TW', dial: '886' }, { code: 'TJ', dial: '992' },
  { code: 'TZ', dial: '255' }, { code: 'TH', dial: '66' }, { code: 'TL', dial: '670' },
  { code: 'TG', dial: '228' }, { code: 'TO', dial: '676' }, { code: 'TT', dial: '1' },
  { code: 'TN', dial: '216' }, { code: 'TR', dial: '90' }, { code: 'TM', dial: '993' },
  { code: 'TV', dial: '688' }, { code: 'UG', dial: '256' }, { code: 'UA', dial: '380' },
  { code: 'AE', dial: '971' }, { code: 'GB', dial: '44' }, { code: 'US', dial: '1' },
  { code: 'UY', dial: '598' }, { code: 'UZ', dial: '998' }, { code: 'VU', dial: '678' },
  { code: 'VE', dial: '58' }, { code: 'VN', dial: '84' }, { code: 'YE', dial: '967' },
  { code: 'ZM', dial: '260' }, { code: 'ZW', dial: '263' },
];

/** Fast lookup for the dialling prefix of a country. */
export const DIAL_BY_CODE: Readonly<Record<string, string>> = Object.fromEntries(
  COUNTRIES.map((country) => [country.code, country.dial]),
);

/**
 * The country's name in the reader's language.
 *
 * Falls back to the ISO code rather than to English: a runtime without CLDR
 * data for this locale should show something unambiguous, not something
 * confidently wrong in the wrong language.
 */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Every country, sorted by its localised name.
 *
 * Sorted with `Intl.Collator` rather than `String.localeCompare` defaults, so
 * accented names file where a French reader expects them and Arabic names sort
 * in Arabic order. The list is long by nature — the student scrolls or types —
 * so the ordering is the whole usability of the control.
 */
export function countriesForLocale(locale: string): { code: string; dial: string; name: string }[] {
  const collator = new Intl.Collator(locale);
  return COUNTRIES.map((country) => ({ ...country, name: countryName(country.code, locale) })).sort(
    (a, b) => collator.compare(a.name, b.name),
  );
}
