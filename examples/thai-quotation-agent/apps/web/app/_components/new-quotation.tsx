"use client";

import { decodeCsvBytes } from "@mintelligence/eve-thai-quotation-core";
import { CheckIcon, MessageSquareIcon, UploadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { useLocale, useT } from "@/app/_components/locale";
import { Step, brandButton } from "@/app/_components/step";
import { createDraftWithAi, createDraftWithoutAi, uploadCatalog } from "@/app/actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import type { Dictionary } from "@/lib/i18n";

type SampleCatalog = "construction-th" | "office-en";

// Labels are in lib/i18n.ts (home.sampleCatalogs and home.sampleInquiries).
const SAMPLE_CATALOGS: SampleCatalog[] = ["construction-th", "office-en"];

type SampleInquiry = keyof Dictionary["home"]["sampleInquiries"];

const SAMPLE_INQUIRIES: { file: SampleInquiry; catalog: SampleCatalog }[] = [
  { file: "01-thai-line-chat.txt", catalog: "construction-th" },
  { file: "02-mixed-electrical.txt", catalog: "construction-th" },
  { file: "03-ambiguous-missing.txt", catalog: "construction-th" },
  { file: "05-unit-mismatch.txt", catalog: "construction-th" },
  { file: "04-english-office.txt", catalog: "office-en" },
];

const MAX_LENGTH = 8000;
const MAX_CATALOG_BYTES = 1_000_000;

/** The price list a draft will be made from. */
type Catalog =
  | { kind: "none" }
  | { kind: "shop" }
  | { kind: "uploaded"; catalogId: string; items: number; label: string; sample?: SampleCatalog; warnings: string[] };

type Mode = "ai" | "rules";

export function NewQuotation() {
  const router = useRouter();
  const locale = useLocale();
  const t = useT().home;
  const common = useT().common;
  const fileInput = useRef<HTMLInputElement>(null);
  // Nothing is chosen at first: a draft priced from a catalog the person did not pick would confuse.
  const [catalog, setCatalog] = useState<Catalog>({ kind: "none" });
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [catalogError, setCatalogError] = useState<string>();
  const [message, setMessage] = useState("");
  const [sendError, setSendError] = useState<string>();
  const [mode, setMode] = useState<Mode>("ai");
  const [creating, setCreating] = useState(false);

  const working = creating;
  const error = sendError;
  const locked = working || catalogBusy;

  async function applyCatalogText(text: string, label: string, sample?: SampleCatalog): Promise<boolean> {
    setCatalogError(undefined);
    setCatalogBusy(true);
    try {
      const result = await uploadCatalog(text);
      if (!result.ok) {
        setCatalogError(result.error);
        return false;
      }
      setCatalog({
        kind: "uploaded",
        catalogId: result.catalogId,
        items: result.items,
        label,
        sample,
        warnings: result.warnings,
      });
      return true;
    } catch {
      setCatalogError(t.catalogSendFailed);
      return false;
    } finally {
      setCatalogBusy(false);
    }
  }

  async function pickSampleCatalog(name: SampleCatalog): Promise<boolean> {
    if (catalog.kind === "uploaded" && catalog.sample === name) return true;
    const text = await (await fetch(`/samples/catalog-${name}.csv`)).text();
    // A sample's label is looked up when shown, so it follows the language toggle.
    return applyCatalogText(text, name, name);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_CATALOG_BYTES) {
      setCatalogError(common.fileTooLarge);
      return;
    }
    const decoded = decodeCsvBytes(new Uint8Array(await file.arrayBuffer()));
    if ("error" in decoded) {
      setCatalogError(decoded.error.message);
      return;
    }
    await applyCatalogText(decoded.text, file.name);
  }

  async function pickSampleInquiry(sample: (typeof SAMPLE_INQUIRIES)[number]) {
    // A sample message only makes sense with the catalog it was written for.
    if (!(await pickSampleCatalog(sample.catalog))) return;
    setMessage(await (await fetch(`/samples/inquiries/${sample.file}`)).text());
  }

  const submit = () => {
    const text = message.trim();
    if (text.length === 0 || locked || catalog.kind === "none") return;
    setSendError(undefined);
    setCreating(true);
    const catalogId = catalog.kind === "uploaded" ? catalog.catalogId : undefined;
    // "ai": the agent's model reads the message. "rules": the built-in rules do, at no cost.
    void (mode === "ai" ? createDraftWithAi(text, catalogId, locale) : createDraftWithoutAi(text, catalogId))
      .then((result) => {
        if (result.ok) router.push(result.path);
        else {
          setSendError(result.error);
          setCreating(false);
        }
      })
      .catch(() => {
        setSendError(t.createFailedRetry);
        setCreating(false);
      });
  };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold">Thai Quotation Copilot</h1>
          <p className="text-muted-foreground text-sm">
            {t.lead}
          </p>
        </div>
        <div className="flex max-w-xs flex-col items-end gap-1.5">
          <SegmentedControl
            aria-label={t.modeLabel}
            options={[
              { value: "ai", label: t.modeAi },
              { value: "rules", label: t.modeRules },
            ]}
            value={mode}
            onValueChange={(value) => setMode(value === "rules" ? "rules" : "ai")}
          />
          <p className="text-muted-foreground text-right text-xs">{mode === "ai" ? t.modeNoteAi : t.modeNoteRules}</p>
        </div>
      </header>

      <Step
        n={1}
        title={t.step1}
        aside={
          catalog.kind === "none" ? (
            <span className="text-muted-foreground text-sm">{t.notLoaded}</span>
          ) : (
            <span className="text-success flex items-center gap-1.5 text-sm">
              <CheckIcon className="size-4" />
              {catalog.kind === "uploaded"
                ? `${catalog.sample ? t.sampleCatalogs[catalog.sample] : catalog.label} · ${common.items(catalog.items.toLocaleString("th-TH"))}`
                : t.shopCatalog}
            </span>
          )
        }
      >
        <div className="flex flex-col gap-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={locked} onClick={() => fileInput.current?.click()}>
            <UploadIcon />
            {t.uploadCsv}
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
          <span className="text-muted-foreground text-sm">{t.orSample}</span>
          {SAMPLE_CATALOGS.map((sample) => (
            <Button
              key={sample}
              aria-pressed={catalog.kind === "uploaded" && catalog.sample === sample}
              variant={catalog.kind === "uploaded" && catalog.sample === sample ? "secondary" : "outline"}
              disabled={locked}
              onClick={() => void pickSampleCatalog(sample)}
            >
              {t.sampleCatalogs[sample]}
            </Button>
          ))}
          <Button
            aria-pressed={catalog.kind === "shop"}
            variant={catalog.kind === "shop" ? "secondary" : "outline"}
            disabled={locked}
            onClick={() => {
              setCatalogError(undefined);
              setCatalog({ kind: "shop" });
            }}
          >
            {t.shopCatalog}
          </Button>
          <a className="text-primary text-sm underline underline-offset-4" href="/catalog">
            {t.viewShopCatalog}
          </a>
        </div>
        {catalogError && (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t.catalogUnusable}</AlertTitle>
            <AlertDescription>{catalogError}</AlertDescription>
          </Alert>
        )}
        {catalog.kind === "uploaded" && catalog.warnings.length > 0 && (
          <Alert variant="warning" role="status">
            <AlertTitle>{t.importedWithWarnings(catalog.warnings.length)}</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-0.5 pl-5">
                {catalog.warnings.slice(0, 5).map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        <p className="text-muted-foreground text-sm">
          {t.columnsLabel} <code>sku, name, unit, unit_price</code> {t.required} · <code>name_en, aliases, category</code>{" "}
          {t.optional} · {t.aliasSeparator} <code>|</code> · {t.uploadNotice} ·{" "}
          <a className="text-primary underline underline-offset-4" href="/samples/catalog-construction-th.csv" download>
            {t.downloadSample}
          </a>
        </p>
        </div>
      </Step>

      <Step n={2} title={t.step2}>
        <div className="flex flex-col gap-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-sm">{t.samplesLabel}</span>
          {SAMPLE_INQUIRIES.map((sample) => (
            <Button
              key={sample.file}
              className="rounded-full"
              size="sm"
              variant="outline"
              disabled={locked}
              onClick={() => void pickSampleInquiry(sample)}
            >
              {t.sampleInquiries[sample.file]}
            </Button>
          ))}
        </div>
        <Textarea
          aria-label={t.messageLabel}
          className="leading-relaxed"
          rows={7}
          maxLength={MAX_LENGTH}
          placeholder={t.messagePlaceholder}
          value={message}
          disabled={working}
          onChange={(event) => setMessage(event.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            className={brandButton}
            disabled={locked || message.trim().length === 0 || catalog.kind === "none"}
            onClick={submit}
          >
            {working ? t.analysing : t.createDraft}
          </Button>
          {catalogBusy && <span className="text-muted-foreground text-sm">{t.checkingCatalog}</span>}
          {!catalogBusy && catalog.kind === "none" && (
            <span className="text-muted-foreground text-sm">{t.loadCatalogFirst}</span>
          )}
        </div>
        </div>
      </Step>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t.createFailed}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <footer className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm">
        {/* The chat talks to the agent from the browser, which only local development allows. */}
        {process.env.NODE_ENV !== "production" ? (
          <a className="inline-flex items-center gap-1.5 underline underline-offset-4" href="/chat">
            <MessageSquareIcon className="size-4" />
            {t.chatLink}
          </a>
        ) : (
          <span />
        )}
        <span>{common.footer}</span>
      </footer>
    </main>
  );
}
