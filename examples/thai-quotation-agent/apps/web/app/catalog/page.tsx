import type { Metadata } from "next";

import { adminState } from "@/lib/admin";
import { desk } from "@/lib/desk";
import { dictionary } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

import { CatalogAdmin, SignIn } from "./catalog-admin";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionary(await getLocale()).catalog.title, robots: { index: false, follow: false } };
}

export const dynamic = "force-dynamic";

export default async function Page() {
  const state = await adminState();
  if (state === "locked") {
    const t = dictionary(await getLocale()).catalog;
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="font-heading text-xl font-semibold">{t.lockedTitle}</h1>
        <p className="text-muted-foreground text-sm">
          {t.lockedBefore} <code>QUOTATION_ADMIN_PASSWORD</code> {t.lockedAfter}
        </p>
      </main>
    );
  }
  if (state === "needs-password") return <SignIn />;
  return <CatalogAdmin initial={await desk.shopCatalog()} />;
}
