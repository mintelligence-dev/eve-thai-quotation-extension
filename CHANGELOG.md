# Changelog

Changes that matter to people who install the packages or run the apps. The format follows [Keep a Changelog](https://keepachangelog.com), and versions follow [Semantic Versioning](https://semver.org).

## Unreleased

### Added
- `examples/thai-quotation-agent`: an English web page. Open any page with `?lang=en`, or press the TH / EN button; the choice is kept in a `lang` cookie and Thai stays the default. Every on-screen label, message and the questions for the customer are in English; the quotation document and its PDF stay in Thai.
- `examples/thai-quotation-agent`: a LINE channel (an eve `defineChannel` using `@mintelligence/chat-adapter-line`, with no Redis: its state lives in the eve session), and the approved quotation as a PDF at `/q/<token>/<quote no>.pdf`, made on the server with headless Chromium. After approval, Telegram receives the PDF as a file and LINE a card that opens it.
- `examples/thai-quotation-agent`: a complete eve agent with a web page and a Telegram channel, deployed at <https://thai-quotation-agent.vercel.app>.
- `README.th.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, this changelog, and issue and pull request templates.

### Changed
- The root README is in English, with the Thai version in `README.th.md`.
- Sample catalogs and messages moved from `public/samples/` to `samples/`.

### Removed
- The original web demo (the Next.js app at the repository root, deployed at thai-quotation-copilot.vercel.app). The example agent replaces it: the same four steps, built on the extension. The demo's code is in the history up to the `web-demo-final` tag.

## New package names (unreleased)

The packages move to M Intelligence's npm scope, `@mintelligence`, like the company's other open-source packages:

| Before | Now |
|---|---|
| `@eve-thai-quotation-extension/eve` | `@mintelligence/eve-thai-quotation` |
| `@eve-thai-quotation-extension/core` | `@mintelligence/eve-thai-quotation-core` |

The first release under the new names is `eve` 0.3.0 and `core` 0.1.1 (the same code as the old `core` 0.1.1). The old packages stay on npm, deprecated, with a pointer to the new names. To move, replace the package names in `package.json` and in your imports; nothing else changes.

## eve 0.3.0 (unreleased)

`@mintelligence/eve-thai-quotation`, the first release under this name. Built with eve 1.4.0, so it needs eve 1.4 or later (0.2.0 needed 1.1). Nothing else changes for an agent that does not turn `sharing` on.

### Added
- With `sharing`, `issue` returns `documentUrl`: `<baseUrl>/q/<token>/<quote no>.pdf`, where the web page serves the issued quotation as a PDF.

### Changed
- With `sharing`, after `issue` the agent replies with the quote number, the total and the PDF link, instead of pasting the quotation text and the draft's edit link. Without `sharing` it still sends the text.

## eve 0.2.0 (2026-11-20)

`@eve-thai-quotation-extension/eve`. `core` stays at 0.1.1. Nothing changes for an agent that does not turn `sharing` on.

### Added
- `sharing` setting: a draft is also kept in storage and gets a link, so a person can open the draft the agent is working on. Storage is a folder (`{ dir }`) or private Vercel Blob (`{ blob }`).
- `@eve-thai-quotation-extension/eve/desk`: `openDesk()` reads, revises and issues a shared draft with the same rules as the tools and no model, for a web page.
- Document details per draft: quotation number, date, valid days, seller name and address, customer address, notes, VAT rate, prices include VAT.
- `allowUploadedCatalogs` (off by default): price a draft from an uploaded catalog instead of the configured one.
- `managedCatalog` (off by default): replace the shop's catalog, change one price, and undo, through the desk; the stored catalog is then used by the tools too.
- `draft` takes an optional `catalogId`; `search` takes an optional `draftId`; `revise` with only a `draftId` returns the draft as it is now.
- The draft view has `problemCodes` and, with sharing, `editUrl`.

### Changed
- An issued quotation carries `notes`, `sellerName`, `sellerDetails` and `customerDetails`.

## 0.1.1 (2026-11-20)

`core` and `eve`. Documentation only: the READMEs on npm now match the repository.

## 0.1.0 (2026-11-20)

First release on npm.

- `@eve-thai-quotation-extension/core`: catalog import with row and column errors, Thai and English matching, review checks, pricing in integer satang with VAT on the document total.
- `@eve-thai-quotation-extension/eve`: `draft`, `search`, `revise` and `issue` tools for an eve agent. `issue` always waits for a person's approval and refuses a total that changed after it was shown.

## Before the packages

A single-page web demo came first: paste a message, review the draft in a table, approve, print or export. Its rules became `core`.
