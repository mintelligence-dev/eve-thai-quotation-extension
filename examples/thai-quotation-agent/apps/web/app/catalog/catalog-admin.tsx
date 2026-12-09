"use client";

import { decodeCsvBytes } from "@mintelligence/eve-thai-quotation-core";
import type { ShopCatalog } from "@mintelligence/eve-thai-quotation/desk";
import { DownloadIcon, Undo2Icon, UploadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { useLocale, useT } from "@/app/_components/locale";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dateTag, type Locale } from "@/lib/i18n";

import { replaceCatalog, setPrice, signIn, undoCatalog, type CatalogResult } from "./actions";

const MAX_CATALOG_BYTES = 1_000_000;

const when = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleString(dateTag(locale), { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" });

export function CatalogAdmin({ initial }: { initial: ShopCatalog }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const locale = useLocale();
  const t = useT().catalog;
  const common = useT().common;
  const [catalog, setCatalog] = useState(initial);
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState("");
  const [pending, startTransition] = useTransition();

  const apply = (run: (locale: Locale) => Promise<CatalogResult>) => {
    setError(undefined);
    setNote(undefined);
    startTransition(async () => {
      const result = await run(locale).catch((): CatalogResult => ({ ok: false, error: common.cannotReach }));
      if (result.ok) {
        setCatalog(result.catalog);
        setNote(result.note);
      } else {
        setError(result.error);
      }
    });
  };

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_CATALOG_BYTES) {
      setError(common.fileTooLarge);
      return;
    }
    const decoded = decodeCsvBytes(new Uint8Array(await file.arrayBuffer()));
    if ("error" in decoded) {
      setError(decoded.error.message);
      return;
    }
    apply((locale) => replaceCatalog(decoded.text, locale));
  }

  const query = filter.trim().toLowerCase();
  const shown = query
    ? catalog.items.filter((item) =>
        [item.sku, item.name, item.nameEn, item.category, ...item.aliases].some((text) => text.toLowerCase().includes(query)),
      )
    : catalog.items;

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <a className="text-muted-foreground text-sm underline underline-offset-4" href="/">
            {t.back}
          </a>
          <h1 className="font-heading mt-1 text-2xl font-semibold">{t.title}</h1>
          <p className="text-muted-foreground text-sm">
            {t.lead}
          </p>
        </div>
        <Badge variant={catalog.source === "stored" ? "success" : "soft"}>
          {catalog.source === "stored"
            ? t.lastEdited(catalog.updatedAt ? when(catalog.updatedAt, locale) : "", catalog.updatedBy ?? "-")
            : t.defaultFile}
        </Badge>
      </header>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{common.failed}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {note && (
        <Alert variant="success" role="status">
          <AlertTitle>{t.saved}</AlertTitle>
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t.replaceTitle}</CardTitle>
          <CardDescription>
            {t.replaceBody}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button disabled={pending} onClick={() => fileInput.current?.click()}>
            <UploadIcon />
            {t.uploadNew}
          </Button>
          <input
            ref={fileInput}
            accept=".csv,text/csv"
            aria-label={common.csvFileLabel}
            className="sr-only"
            type="file"
            onChange={(event) => {
              void onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <Button asChild variant="outline">
            <a href="/catalog/download">
              <DownloadIcon />
              {t.downloadCurrent}
            </a>
          </Button>
          <Button variant="outline" disabled={pending || !catalog.canUndo} onClick={() => apply((locale) => undoCatalog(locale))}>
            <Undo2Icon />
            {t.undo}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.itemsTitle(catalog.items.length.toLocaleString("th-TH"))}</CardTitle>
          <CardDescription>{t.itemsBody}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Input
            aria-label={t.searchLabel}
            className="max-w-sm"
            placeholder={t.searchPlaceholder}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.colSku}</TableHead>
                  <TableHead className="min-w-64">{t.colItem}</TableHead>
                  <TableHead>{t.colUnit}</TableHead>
                  <TableHead className="w-36 text-right">{t.colPrice}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-muted-foreground py-6 text-center">
                      {t.noMatches}
                    </TableCell>
                  </TableRow>
                )}
                {shown.map((item) => (
                  <TableRow key={item.sku} className="align-top">
                    <TableCell className="whitespace-nowrap">{item.sku}</TableCell>
                    <TableCell className="whitespace-normal">
                      {item.name}
                      {item.aliases.length > 0 && (
                        <p className="text-muted-foreground text-xs">
                          {t.aliases} {item.aliases.join(", ")}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{item.unit}</TableCell>
                    <TableCell className="text-right">
                      <PriceInput
                        key={`${item.sku}:${item.unitPrice}`}
                        label={t.priceLabel(item.name)}
                        price={item.unitPrice}
                        disabled={pending}
                        onCommit={(price) => apply((locale) => setPrice(item.sku, price, locale))}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

function PriceInput({
  label,
  price,
  disabled,
  onCommit,
}: {
  label: string;
  price: string;
  disabled: boolean;
  onCommit: (price: string) => void;
}) {
  const [text, setText] = useState(price);
  const plain = (value: string) => value.replace(/,/g, "").trim();
  const commit = () => {
    if (plain(text) !== "" && Number(plain(text)) !== Number(plain(price))) onCommit(plain(text));
    else setText(price);
  };
  return (
    <Input
      aria-label={label}
      className="num ml-auto w-28 text-right"
      inputMode="decimal"
      value={text}
      disabled={disabled}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

export function SignIn() {
  const router = useRouter();
  const t = useT().catalog;
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-4">
      <h1 className="font-heading text-xl font-semibold">{t.signInTitle}</h1>
      <p className="text-muted-foreground text-sm">{t.signInBody}</p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setWrong(false);
          startTransition(async () => {
            const result = await signIn(password);
            if (result.ok) router.refresh();
            else setWrong(true);
          });
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="admin-password">{t.password}</Label>
          <Input
            id="admin-password"
            autoComplete="current-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {wrong && (
          <p className="text-destructive text-sm" role="alert">
            {t.wrongPassword}
          </p>
        )}
        <Button disabled={pending || password === ""} type="submit">
          {t.signIn}
        </Button>
      </form>
    </main>
  );
}
