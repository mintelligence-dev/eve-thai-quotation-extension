# Thai Quotation Agent

An [eve](https://eve.dev) agent that drafts Thai and English quotations from a customer's message, priced from the shop's own catalog, and issues one only after a person approves. It is a working example of [`@mintelligence/eve-thai-quotation`](https://github.com/mintelligence-dev/eve-thai-quotation-extension/tree/main/packages/eve): the agent was made with `eve init`, the quotation tools were added with `eve add`, and everything else here is the web page and the Telegram and LINE channels around them.

Live: <https://thai-quotation-agent.vercel.app> · Telegram: [@thai_quotation_bot](https://t.me/thai_quotation_bot) (a test bot)

## What you can do with it

| Where | What happens |
|---|---|
| **Web, steps 1–2** (`/`) | Choose a catalog (the shop's, a sample, or upload a CSV), paste the customer's message, choose "AI" or "no AI", and get a draft. |
| **Web, steps 3–4** (`/q/<token>`) | Check each line, change the item or quantity, add or remove lines, set VAT and the document details, tick "I checked", approve. Then download the PDF, print, or download CSV. |
| **Telegram** | Send the customer's message to the bot. It replies with the draft, asks about unclear lines, gives the link to the same draft on the web, and shows Approve / Deny buttons before it issues. Once approved, the quotation arrives in the chat as a PDF file. |
| **LINE** | The same conversation with a LINE Official Account. Approve / Deny is a card, and the approved quotation is a card with a button that opens its PDF (LINE bots cannot send files). |
| **PDF** (`/q/<token>/<quote no>.pdf`) | The approved quotation as an A4 PDF, made on the server with headless Chromium from the same page a person prints, so Thai text is laid out correctly. A draft that is not approved has no PDF. |
| **Shop catalog** (`/catalog`) | See every item, change a price, replace the whole catalog with a CSV, download it, undo the last change. Needs the admin password. |
| **Shop catalog in Telegram** | An admin sends a `.csv` file to the bot, or `/price <sku> <price>`. `/catalog` shows the status, `/myid` shows your Telegram user id. |

Prices always come from a catalog. The model reads messages; it never writes a price, and catalog changes in Telegram are handled by code, not by the model.

## How it fits together

```
Web page ───────────┐
Telegram ───────────┼─→ agent (model reads the message) ─→ quotation tools ─→ draft in storage, with a link
LINE ───────────────┘                                                              │
                                              draft page on the web  ←─────────────┘
                                              (edits and approval, no model)
                                              approved → PDF at /q/<token>/<quote no>.pdf → sent to the chat
```

- `agent/extensions/quotation.ts` mounts the extension. `quotation.config.ts` holds its settings, shared with the web app.
- `quotation.desk.ts` opens the extension's `desk`: the same rules as the tools, for code that works on a draft without a model.
- `apps/web` is the Next.js app (Mintel UI theme). "AI" mode calls the agent from the server; "no AI" mode uses the built-in rules and costs nothing.
- `agent/channels/telegram.ts` is the Telegram channel, with the admin commands. After `issue`, it uploads the quotation's PDF to the chat.
- `agent/channels/line.ts` is the LINE channel, an eve channel of its own (`defineChannel`) like eve's Telegram channel: LINE's reply token and the conversation are kept in the eve session, so it needs no Redis or other store. The LINE parts (signature check, Markdown to Flex, the API client) come from Mintel's [`@mintelligence/chat-adapter-line`](https://github.com/mintelligence-dev/chat-adapter-line). After `issue`, it adds a card that opens the PDF to the agent's reply.
- `apps/web/app/q/[token]/[file]/route.ts` serves the PDF; `apps/web/lib/pdf.ts` prints the page with headless Chromium (`@sparticuz/chromium` on Vercel, your own Chrome locally, or `CHROME_PATH`).
- Drafts and stored catalogs live in a private Vercel Blob store in production, and in `.data/` on your machine.

## Run it locally

Needs Node 24 or newer and Vercel CLI 59.16 or newer. This folder is a project of its own, not part of the repository's npm workspace: copy it out, or run the commands from inside it.

```bash
cp .env.example .env.local   # then fill in what you need
npm install
npx vercel@latest dev --local --listen 4320   # the web app and the agent together
```

Open <http://localhost:4320>. "No AI" mode works straight away. "AI" mode needs model access: link a Vercel project (`npx eve link`) or put `AI_GATEWAY_API_KEY` in `.env.local`.

The page is in Thai. For English, open any page with `?lang=en` (`?lang=th` goes back), or press the TH / EN button at the bottom right; the choice is kept in a `lang` cookie. The quotation itself and its PDF stay a Thai business document.

To add a [Mintel UI](https://mintel-ui.vercel.app) component, run the shadcn CLI from this folder, not from `apps/web`: `npx shadcn@latest add @mintel/<name>`. `components.json` is here because the CLI needs a `package.json` next to it. Answer no if it asks to overwrite `lib/utils.ts`.

Stopping `vercel dev` can leave its child processes running and still serving old code. If a change does not show up, check for leftover `next dev` and `eve` processes from this folder.

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmintelligence-dev%2Feve-thai-quotation-extension%2Ftree%2Fmain%2Fexamples%2Fthai-quotation-agent&project-name=thai-quotation-agent&repository-name=thai-quotation-agent&env=QUOTATION_ADMIN_PASSWORD%2CAI_GATEWAY_API_KEY&envDescription=QUOTATION_ADMIN_PASSWORD%3A%20the%20password%20for%20the%20%2Fcatalog%20page%2C%20where%20prices%20are%20changed.%20AI_GATEWAY_API_KEY%3A%20an%20AI%20Gateway%20key%20with%20a%20spending%20limit%2C%20because%20anyone%20who%20can%20open%20the%20page%20can%20use%20AI%20mode.&envLink=https%3A%2F%2Fgithub.com%2Fmintelligence-dev%2Feve-thai-quotation-extension%2Ftree%2Fmain%2Fexamples%2Fthai-quotation-agent%23environment-variables&stores=%5B%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D)

The button copies this folder into a new repository in your GitHub account and creates a Vercel project from it. On the way it:

1. **asks for two values**, `QUOTATION_ADMIN_PASSWORD` and `AI_GATEWAY_API_KEY` (see [Environment variables](#environment-variables));
2. **creates a private Blob store** and connects it, which sets `BLOB_READ_WRITE_TOKEN`. Drafts and the shop's catalog are kept there;
3. **builds and deploys** the web page and the agent together in one project (`vercel.ts`).

Telegram and LINE are optional and added afterwards (see [Telegram](#telegram) and [LINE](#line)).

ปุ่มนี้คัดลอกโฟลเดอร์นี้ไปเป็น repo ใหม่ใน GitHub ของคุณ สร้างโปรเจกต์บน Vercel ให้กรอกรหัสผ่านหน้าแคตตาล็อกและ key ของ AI Gateway สร้าง Blob store แบบ private สำหรับเก็บร่างใบเสนอราคาและแคตตาล็อก แล้ว deploy หน้าเว็บกับ agent พร้อมกัน ส่วน Telegram และ LINE เพิ่มทีหลังได้

### Environment variables

| Variable | Needed | What it does | Where it comes from |
|---|---|---|---|
| `QUOTATION_ADMIN_PASSWORD` | yes | The password for `/catalog`, where the shop's prices are replaced or edited. Without it the page stays locked in production. | Any password you choose. You type it into the button's form. |
| `AI_GATEWAY_API_KEY` | yes, with the button | The model key for "AI" mode. **Anyone who can open the page can use AI mode**, so give this key a spending limit. Without a key the deployment would use the project's own AI Gateway access, with no limit of its own. | [vercel.com/ai-gateway](https://vercel.com/ai-gateway): create a key and set a budget. |
| `BLOB_READ_WRITE_TOKEN` | yes | The private Blob store for drafts and the catalog. Without it, drafts would be written to a folder that does not persist on Vercel. | Set by the Blob store the button creates. |
| `TELEGRAM_BOT_TOKEN` | for Telegram | The bot's token. | [@BotFather](https://t.me/BotFather). |
| `TELEGRAM_WEBHOOK_SECRET_TOKEN` | for Telegram | Any long random string. Requests from Telegram without it are refused. | `openssl rand -hex 32` |
| `QUOTATION_ADMIN_TELEGRAM_IDS` | for catalog changes in Telegram | Comma-separated Telegram user ids allowed to change prices from the bot. Nobody can until this is set. | Send `/myid` to the bot. |
| `LINE_CHANNEL_SECRET` | for LINE | Checks that each webhook really comes from LINE. | LINE Developers Console → your Messaging API channel → Basic settings. |
| `LINE_CHANNEL_ACCESS_TOKEN` | for LINE | Sends the bot's replies. | The same channel → Messaging API → Channel access token (long-lived). |
| `QUOTATION_WEB_URL` | only with a custom domain | The address draft links are built from. | Defaults to the project's production URL. |

| ตัวแปร | ทำอะไร |
|---|---|
| `QUOTATION_ADMIN_PASSWORD` | รหัสผ่านหน้า `/catalog` ที่ใช้แก้ราคาสินค้าของร้าน ถ้าไม่ตั้ง หน้านี้จะล็อกไว้บน production |
| `AI_GATEWAY_API_KEY` | key ของโมเดลสำหรับโหมด "ใช้ AI" **ใครเปิดหน้าเว็บได้ก็ใช้โหมดนี้ได้** จึงควรตั้งงบของ key ไว้ |
| `BLOB_READ_WRITE_TOKEN` | ที่เก็บร่างใบเสนอราคาและแคตตาล็อก แบบ private ปุ่มสร้างให้ |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_WEBHOOK_SECRET_TOKEN` / `QUOTATION_ADMIN_TELEGRAM_IDS` | เฉพาะเมื่อใช้ Telegram: token ของ bot, รหัสลับของ webhook และรายชื่อคนที่แก้ราคาผ่าน bot ได้ |
| `LINE_CHANNEL_SECRET` / `LINE_CHANNEL_ACCESS_TOKEN` | เฉพาะเมื่อใช้ LINE: รหัสลับที่ใช้ตรวจว่า webhook มาจาก LINE จริง และ token สำหรับส่งข้อความตอบ ไม่ต้องมี Redis |
| `QUOTATION_WEB_URL` | ใช้เมื่อมีโดเมนของตัวเอง เป็นที่อยู่ที่ใช้สร้างลิงก์ร่างใบเสนอราคาและลิงก์ PDF |

To change a value later: `vercel env add <NAME> production`, then redeploy.

### Telegram

Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET_TOKEN` and, if admins change prices from the bot, `QUOTATION_ADMIN_TELEGRAM_IDS`, then redeploy. Change `BOT_USERNAME` in `agent/channels/telegram.ts` to your bot's username, so the bot answers in groups when it is mentioned.

Register the Telegram webhook once:

```bash
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<your-domain>/eve/v1/telegram","secret_token":"'"$TELEGRAM_WEBHOOK_SECRET_TOKEN"'","allowed_updates":["message","callback_query"]}'
```

### LINE

1. In the [LINE Developers Console](https://developers.line.biz/console/), create a **Messaging API** channel for a LINE Official Account. Use a channel of its own: a channel has one webhook URL.
2. Set `LINE_CHANNEL_SECRET` and `LINE_CHANNEL_ACCESS_TOKEN`, then redeploy. Nothing else is needed: no Redis.
3. In the channel's Messaging API tab, set the webhook URL to `https://<your-domain>/line/webhook` (`vercel.ts` routes it to the agent), turn on **Use webhook**, and turn off **Auto-reply messages** in the LINE Official Account Manager so only the agent answers.

In a one-to-one chat every message goes to the agent; in a group the bot answers only when it is mentioned. Answers go out with the reply token of the message or button press when it is under a minute old, which LINE does not count against the account's message quota, and as a push otherwise. Catalog admin commands are Telegram-only.

The starting catalog is `data/starter-catalog.ts` (the same items as `data/catalog.csv`). After deploying, replace it on `/catalog` or by sending a CSV to the bot; you do not need to redeploy to change prices.

### Deploy from the command line instead

```bash
npx eve link --project <name> --team <team>
npx vercel@latest blob create-store <store-name> --access private --yes
npx vercel env add QUOTATION_ADMIN_PASSWORD production
npx vercel env add AI_GATEWAY_API_KEY production
npx eve deploy --yes
```

## Who can do what

Read this before you put real prices or customers into a deployment.

- **Anyone with the address** can make drafts in both modes, and can upload a catalog for their own draft. "AI" mode spends model credit, so set a capped key.
- **Anyone with a draft's link** can read that draft, change it, and approve it. The PDF link contains the draft's link, so whoever gets the PDF link can also open the approved quotation's page (it can no longer be changed). There is no sign-in on draft pages. Links are unguessable (128 random bits) and stop working after 30 days, but treat a link like the document itself.
- **The shop's catalog** can be changed only with the admin password on the web, or by the listed admins in a private Telegram chat.
- **In Telegram and LINE**, the person talking to the bot approves their own quotation (`approval: { by: "requester" }`). The LINE channel answers an approval as the member who pressed the button, so in a LINE group only the member who asked can approve; another member's press is refused without a message. That suits a bot your own staff use. For a bot customers talk to, switch to `{ by: "approvers", principals: [...] }` in `agent/extensions/quotation.ts`.
- **The agent itself** is not open to browsers in production. The web page reaches it from the server, and only to make a draft.
- Two people changing the same draft at the same moment can overwrite each other.

## What was tested

On the deployed site, in a browser: a mixed Thai and English message in "AI" mode produced six matched lines; document details were saved; approving produced quotation `QT-20261120-191257` with the right total. The catalog page asks for the password, the agent's session route refuses outside callers, and the Telegram route refuses a request without the secret.

Locally: "no AI" mode gave the same lines, statuses and questions as the earlier web demo on its samples; the item picker (close matches, catalog search, adding a line) and the date picker on a draft; changing a price on `/catalog`; the storage layer against the real private Blob store.

Locally, with LINE's and Telegram's APIs answered by a local stand-in and a real model:
- LINE, one-to-one: a message produced a draft; "issue" showed the approval card (sent with the reply token); approving issued the quotation, and one reply carried a short message plus the card with the PDF button. A webhook with a wrong signature got 401.
- LINE, after the agent process was stopped and started again (`eve dev --resume`) between the approval card and the press: approving still worked and still used the reply token, so nothing lives in the process's memory.
- LINE group: a message without a mention was ignored; with a mention the bot answered; another member's approve press issued nothing; the asker's press then issued it.
- Telegram: approving issued the quotation and the bot uploaded the PDF (`sendDocument`) with a caption.
- The PDF route returns the A4 PDF for an approved quotation and 404 for a draft that is not approved; the PDF was checked by eye for Thai tone marks and vowels.

Not tested: a real LINE Official Account, the deployed PDF route on Vercel (Chromium cold start and memory), a real conversation with the Telegram bot on the deployment, the Telegram admin commands as a real admin, uploading a CSV file through the button, printing, the downloaded CSV, phones, dark mode on the reworked pages, and the spending cap actually stopping requests.

## Known gaps

- LINE cannot receive files from a bot, so on LINE the PDF opens from a button rather than arriving as a file.
- The PDF is made again on each request (a few seconds when Chromium starts cold); it is not stored.
- An approved quotation cannot be reopened.

## License

MIT. Sample catalogs and messages are made up.
