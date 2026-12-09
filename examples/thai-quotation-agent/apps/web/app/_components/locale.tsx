"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { DEFAULT_LOCALE, LOCALE_COOKIE, dictionary, type Locale } from "@/lib/i18n";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** Gives client components the locale the server rendered with (root layout reads the cookie). */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export const useLocale = () => useContext(LocaleContext);
export const useT = () => dictionary(useLocale());

/** TH / EN switch. Saves the choice in the cookie and re-renders on the server; client state stays. */
export function LocaleToggle() {
  const locale = useLocale();
  const router = useRouter();
  const next: Locale = locale === "th" ? "en" : "th";
  return (
    <Button
      aria-label={dictionary(locale).toggles.toOtherLanguage}
      className="gap-1 px-2 text-xs"
      size="sm"
      variant="outline"
      onClick={() => {
        document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
    >
      <span className={locale === "th" ? "font-semibold" : "text-muted-foreground"}>TH</span>
      <span className="text-muted-foreground">/</span>
      <span className={locale === "en" ? "font-semibold" : "text-muted-foreground"}>EN</span>
    </Button>
  );
}
