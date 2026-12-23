// A guess at the money a newcomer pays with, so that their first amount is
// in it without a visit to the settings. It is only a start: the currency of
// an expense is one tap away, and the main one follows what the user's
// splits are in as soon as there are any.

import { type Minor, type Rates, convert, currencyOfRegion, minorDigits } from "@nonbank/core";

/** What a device tells about where it is. */
export interface Device {
  /** Like "Europe/Belgrade"; null when the device doesn't say. */
  timeZone: string | null;
  /** The user's languages, the preferred one first: "sr-RS", "en". */
  languages: readonly string[];
  /** The time zones of a country, by its two letters. Empty when the device doesn't know. */
  zonesOf: (region: string) => readonly string[];
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Zones that got a new name: a device says either, depending on its age. */
const RENAMED: Readonly<Record<string, string>> = {
  "Asia/Calcutta": "Asia/Kolkata", "Europe/Kiev": "Europe/Kyiv", "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon", "Asia/Dacca": "Asia/Dhaka", "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Godthab": "America/Nuuk", "Atlantic/Faeroe": "Atlantic/Faroe",
};
const current = (zone: string) => RENAMED[zone] ?? zone;

/**
 * The currency of the country the device is in: by its time zone, which
 * says where the person lives, and failing that by the country of their
 * language. Null when neither says anything.
 */
export function likelyCurrency(device: Device): string | null {
  const regions = device.languages.map(regionOf).filter((region) => region !== null);
  return ofTimeZone(device, regions) ?? regions.map(currencyOfRegion).find((currency) => currency !== null) ?? null;
}

function ofTimeZone({ timeZone, zonesOf }: Device, likely: readonly string[]): string | null {
  // "UTC" and "Etc/GMT+3" are a clock, not a place.
  if (!timeZone || !timeZone.includes("/") || timeZone.startsWith("Etc/")) return null;
  const zone = current(timeZone);
  const isIn = (region: string) => zonesOf(region).some((other) => current(other) === zone);

  // Most people are at home: the country of their language is asked first, and that is the whole of it.
  for (const region of likely) {
    const currency = currencyOfRegion(region);
    if (currency && isIn(region)) return currency;
  }
  const found = new Set<string>();
  for (const a of LETTERS) {
    for (const b of LETTERS) {
      const currency = currencyOfRegion(a + b);
      if (currency && isIn(a + b)) found.add(currency);
    }
  }
  // A zone shared by countries with different money says nothing.
  return found.size === 1 ? [...found][0]! : null;
}

/** The country of a language tag: the one it names, or the one most of its speakers live in. */
function regionOf(language: string): string | null {
  try {
    const locale = new Intl.Locale(language);
    return locale.region ?? locale.maximize().region ?? null;
  } catch {
    // Not a language tag.
    return null;
  }
}

/** This device, as far as the browser tells. `more` are languages known from elsewhere, like the one of the user's Telegram. */
export function thisDevice(more: readonly (string | undefined)[] = []): Device {
  let timeZone: string | null = null;
  try {
    timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    // An old browser: the languages will do.
  }
  const own = typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language];
  return {
    timeZone,
    languages: [...own, ...more].filter((language): language is string => Boolean(language)),
    zonesOf: (region) => {
      try {
        // The standard changed its mind about the name: older browsers have a property, newer ones a method.
        const locale = new Intl.Locale(`und-${region}`) as Intl.Locale & { getTimeZones?: () => string[]; timeZones?: string[] };
        return locale.getTimeZones?.() ?? locale.timeZones ?? [];
      } catch {
        return [];
      }
    },
  };
}

/** The sum of the example a newcomer plays with: about a pizza for two, as a round number in their money. €20, 2,000 dinars. */
export function exampleAmount(currency: string, rates: Rates | null): Minor {
  const unit = 10 ** minorDigits(currency);
  const about = (convert(2000, "EUR", currency, rates) ?? 0) / unit;
  // Without rates twenty of anything will do.
  if (!(about >= 1)) return 20 * unit;
  const step = 10 ** Math.floor(Math.log10(about));
  return Math.round(about / step) * step * unit;
}
