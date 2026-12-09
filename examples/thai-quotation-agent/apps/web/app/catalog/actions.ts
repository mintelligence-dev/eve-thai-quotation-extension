"use server";

import type { ShopCatalog } from "@mintelligence/eve-thai-quotation/desk";

import { requireAdmin, signInAdmin } from "@/lib/admin";
import { desk } from "@/lib/desk";
import { dictionary, toLocale, type Dictionary, type Locale } from "@/lib/i18n";

export type CatalogResult = { ok: true; catalog: ShopCatalog; note: string } | { ok: false; error: string };

/** `locale` picks the language of the note and errors; anything unknown means Thai. */
async function change(locale: Locale | undefined, run: (t: Dictionary) => Promise<string>): Promise<CatalogResult> {
  const known = toLocale(locale);
  const t = dictionary(known);
  try {
    await requireAdmin(known);
    const note = await run(t);
    return { ok: true, catalog: await desk.shopCatalog(), note };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : t.common.failed };
  }
}

export async function replaceCatalog(csv: string, locale?: Locale): Promise<CatalogResult> {
  return change(locale, async (t) => {
    const { items } = await desk.setShopCatalog(csv, "web");
    return t.catalog.replaced(items.toLocaleString("th-TH"));
  });
}

export async function setPrice(sku: string, price: string, locale?: Locale): Promise<CatalogResult> {
  return change(locale, async (t) => {
    const changed = await desk.setShopPrice(sku, price, "web");
    return t.catalog.priceChanged(changed.sku, changed.unitPrice);
  });
}

export async function undoCatalog(locale?: Locale): Promise<CatalogResult> {
  return change(locale, async (t) => {
    await desk.undoShopCatalog("web");
    return t.catalog.undone;
  });
}

export async function signIn(password: string): Promise<{ ok: boolean }> {
  return { ok: await signInAdmin(password.slice(0, 200)) };
}
