/**
 * LINE Official Account, through the Chat SDK channel and Mintel's LINE adapter
 * (`@m-intelligence/chat-adapter-line`). The adapter verifies LINE's signature, keeps reply
 * tokens, and renders cards as Flex messages; eve runs the session and the approval buttons.
 *
 * Webhook URL: POST https://<deployment>/eve/v1/line
 * Needs LINE_CHANNEL_SECRET and LINE_CHANNEL_ACCESS_TOKEN. Set REDIS_URL in production: reply
 * tokens, subscriptions and the approval prompts live in the state store, and memory loses
 * them on every cold start.
 */
import { randomBytes } from "node:crypto";

import { createMemoryState } from "@chat-adapter/state-memory";
import { createRedisState } from "@chat-adapter/state-redis";
import { createLineAdapter, lineFlex, type LineOutboundMessage } from "@m-intelligence/chat-adapter-line";
import type { Message, Thread } from "chat";
import { chatSdkChannel } from "eve/channels/chat-sdk";
import type { SessionAuthContext } from "eve/context";

import { quotationConfig } from "../../quotation.config";
import { caption, issuedDocument, type IssuedDocument } from "../lib/issued-document";

/**
 * LINE is optional. Without its credentials the channel still loads (the build evaluates it),
 * but with a random secret nobody knows, so no webhook passes the signature check.
 */
const lineConfigured = Boolean(process.env.LINE_CHANNEL_SECRET?.trim() && process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim());
const line = lineConfigured
  ? createLineAdapter()
  : createLineAdapter({
      channelSecret: randomBytes(32).toString("hex"),
      channelAccessToken: "not-configured",
      botUserId: "U00000000000000000000000000000000",
    });

const redisUrl = process.env.REDIS_URL?.trim();
if (lineConfigured && !redisUrl) {
  console.warn("[line] REDIS_URL is not set: using in-memory state, which a cold start empties.");
}
const state = redisUrl ? createRedisState({ url: redisUrl }) : createMemoryState();

/**
 * Who a LINE user is to eve. The same shape for a message and for a button press, so with
 * `approval: { by: "requester" }` the person who asked is the one whose "approve" counts.
 */
function lineAuth(user: { userId: string; fullName?: string }): SessionAuthContext {
  const attributes: Record<string, string> = {};
  if (user.fullName) attributes.displayName = user.fullName;
  return {
    authenticator: "line",
    principalType: "user",
    principalId: user.userId,
    attributes,
  };
}

/** An issued quotation waits here until the agent's reply goes out, so both share one reply. */
const pendingKey = (threadId: string) => `quotation:document:${threadId}`;
const PENDING_MS = 15 * 60_000;

/** A card with the quotation's number and total, and a button that opens its PDF. */
function documentCard(document: IssuedDocument): LineOutboundMessage {
  const open = new URL(document.url);
  // Open in the phone's browser, which can save and share the PDF, not in LINE's own.
  open.searchParams.set("openExternalBrowser", "1");
  return lineFlex(caption(document), {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        { type: "text", text: "ใบเสนอราคา", weight: "bold", size: "lg" },
        { type: "text", text: `เลขที่ ${document.quoteNo}`, size: "sm", color: "#555555" },
        ...(document.customerName
          ? [{ type: "text" as const, text: `ลูกค้า ${document.customerName}`, size: "sm" as const, color: "#555555", wrap: true }]
          : []),
        { type: "text", text: `ยอดรวม ${document.grandTotal} บาท`, weight: "bold", size: "md", margin: "md" },
        { type: "text", text: "รวมภาษีมูลค่าเพิ่มแล้ว", size: "xs", color: "#888888" },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      contents: [
        { type: "button", style: "primary", action: { type: "uri", label: "เปิดใบเสนอราคา (PDF)", uri: open.href } },
      ],
    },
  });
}

const { bot, channel, send } = chatSdkChannel({
  adapters: { line },
  state,
  // LINE cannot edit a sent message, so each answer goes out once.
  streaming: false,
  userName: quotationConfig.sellerName || "Thai Quotation",
  // A press on "approve" resumes the session as the person who pressed it.
  resolveInputAuth: (event) => (event.user ? lineAuth(event.user) : null),
  events: {
    // LINE has no file messages for bots, so an issued quotation is a card that opens the PDF.
    async "call.settled"(event, ctx) {
      const document = issuedDocument(ctx.view, event.data.callId);
      const thread = ctx.channel.thread;
      if (document && thread) await state.set(pendingKey(thread.id), document, PENDING_MS);
    },
    // The reply as LINE renders Markdown, with the quotation card after it when one is waiting.
    async "content.completed"(event, ctx) {
      const { kind, phase, value } = event.data;
      // Narration is text written before a tool call; only the turn's reply is posted.
      if (kind !== "text" || phase === "narration" || typeof value !== "string" || !value) return;
      const thread = ctx.channel.thread;
      if (!thread) return;
      const messages = await line.renderLineMessages({ markdown: value });
      const document = await state.get<IssuedDocument>(pendingKey(thread.id));
      if (document) {
        await state.delete(pendingKey(thread.id));
        messages.push(documentCard(document));
      }
      // One reply holds at most five messages; the rest go in a second one.
      for (let i = 0; i < messages.length; i += 5) await line.sendLineMessages(thread.id, messages.slice(i, i + 5));
    },
  },
});

/** One to one: every message goes to the agent. */
bot.onDirectMessage(async (thread: Thread, message: Message) => {
  await thread.subscribe();
  await send(message.text, { auth: lineAuth(message.author), thread, idempotencyKey: message.id, title: "LINE" });
});

bot.onSubscribedMessage(async (thread: Thread, message: Message) => {
  // In a group, only a message that mentions the bot is for it.
  if (!thread.isDM && !message.isMention) return;
  await send(message.text, { auth: lineAuth(message.author), thread, idempotencyKey: message.id });
});

/** In a group, the bot answers when it is mentioned, and does not read along otherwise. */
bot.onNewMention(async (thread: Thread, message: Message) => {
  await send(message.text, { auth: lineAuth(message.author), thread, idempotencyKey: message.id, title: "LINE" });
});

export default channel;
