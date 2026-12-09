import { cookies } from "next/headers";

import { LOCALE_COOKIE, toLocale, type Locale } from "./i18n";

/** The visitor's locale, from the `lang` cookie (set by `?lang=en` or the TH/EN toggle). Server only. */
export async function getLocale(): Promise<Locale> {
  return toLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}
