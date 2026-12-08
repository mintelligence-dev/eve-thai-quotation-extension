/**
 * LINE Official Account, as an eve channel of its own (`defineChannel`), the way eve's Telegram
 * channel works: what a conversation needs between webhook calls, such as LINE's reply token,
 * lives in the eve session's channel state. No Redis or other store is needed.
 *
 * Mintel's LINE adapter (`@m-intelligence/chat-adapter-line`) supplies the LINE parts: the
 * signature check, Markdown to Flex, message builders and the API client.
 *
 * Webhook URL: POST https://<deployment>/line/webhook (routed to the agent in vercel.ts).
 * Needs LINE_CHANNEL_SECRET and LINE_CHANNEL_ACCESS_TOKEN; without them the route answers 503.
 */
import {
  flexBubble,
  flexButton,
  flexText,
  isInvalidReplyToken,
  lineFlex,
  lineText,
  markdownToFlex,
  markdownToLineText,
  postbackAction,
  requestLineApi,
  shouldRenderFlex,
  splitText,
  uriAction,
  verifySignature,
  type LineOutboundMessage,
} from "@m-intelligence/chat-adapter-line";
import { parseMarkdown } from "chat";
import { defineChannel, POST } from "eve/channels";
import type { SessionAuthContext } from "eve/context";

import { caption, issuedDocument, type IssuedDocument } from "../lib/issued-document";

export const LINE_WEBHOOK_PATH = "/line/webhook";

/** What a conversation keeps between webhook calls. Saved with the eve session. */
interface LineState {
  /** Who replies go to when there is no reply token: a user, group or room id. */
  to: string | null;
  kind: "user" | "group" | "room" | null;
  /** The latest webhook's reply token: free to use, once, for about a minute. */
  replyToken: string | null;
  replyTokenAt: number | null;
  /** An issued quotation whose card goes out with the agent's next reply. */
  document: IssuedDocument | null;
}

const INITIAL: LineState = { to: null, kind: null, replyToken: null, replyTokenAt: null, document: null };

/** LINE says a reply token lasts about a minute; stop a little before. */
const REPLY_TOKEN_MS = 50_000;
/** At most five messages go in one reply or push. */
const PER_REQUEST = 5;
/** Postback data of an approval button: `eve:<interactionId>:<optionId>`. */
const ANSWER = /^eve:([^:]+):(.+)$/;
const OPTION_LABELS: Record<string, string> = { approve: "อนุมัติ", deny: "ไม่อนุมัติ" };

// ---------------------------------------------------------------------------------------------
// LINE's webhook, as much of it as this channel reads.

type LineSource =
  | { type: "user"; userId: string }
  | { type: "group"; groupId: string; userId?: string }
  | { type: "room"; roomId: string; userId?: string };

interface LineEvent {
  type: string;
  mode?: "active" | "standby";
  webhookEventId: string;
  timestamp: number;
  replyToken?: string;
  source: LineSource;
  message?: { type: string; text?: string; mention?: { mentionees?: { isSelf?: boolean }[] } };
  postback?: { data: string };
}

const addressOf = (source: LineSource): string =>
  source.type === "user" ? `user:${source.userId}` : source.type === "group" ? `group:${source.groupId}` : `room:${source.roomId}`;

const targetOf = (source: LineSource): string =>
  source.type === "user" ? source.userId : source.type === "group" ? source.groupId : source.roomId;

/**
 * Who a LINE user is to eve, the same for a message and for a button press, so with
 * `approval: { by: "requester" }` only the person who asked can approve.
 */
const lineAuth = (userId: string | undefined): SessionAuthContext | null =>
  userId ? { authenticator: "line", principalType: "user", principalId: userId, attributes: {} } : null;

// ---------------------------------------------------------------------------------------------
// Sending.

const api = () => ({
  apiUrl: "https://api.line.me",
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim() ?? "",
});

/** The reply token, if it is still usable; it is spent as soon as it is taken. */
function takeReplyToken(state: LineState): string | null {
  const token = state.replyToken;
  const fresh = token && state.replyTokenAt !== null && Date.now() - state.replyTokenAt < REPLY_TOKEN_MS;
  state.replyToken = null;
  state.replyTokenAt = null;
  return fresh ? token : null;
}

/** Replies when the reply token allows (free), and pushes otherwise (counted against the quota). */
async function post(state: LineState, messages: LineOutboundMessage[]): Promise<void> {
  for (let i = 0; i < messages.length; i += PER_REQUEST) {
    const batch = messages.slice(i, i + PER_REQUEST);
    const replyToken = takeReplyToken(state);
    if (replyToken) {
      try {
        await requestLineApi(api(), "/v2/bot/message/reply", { body: { replyToken, messages: batch } });
        continue;
      } catch (error) {
        if (!isInvalidReplyToken(error)) throw error;
      }
    }
    if (!state.to) throw new Error("No LINE conversation to send to.");
    await requestLineApi(api(), "/v2/bot/message/push", { body: { to: state.to, messages: batch } });
  }
}

/** The agent's Markdown as LINE shows it: plain text, or Flex when it has tables or headings. */
function render(markdown: string): LineOutboundMessage[] {
  const ast = parseMarkdown(markdown);
  if (shouldRenderFlex(ast, "auto")) {
    const flex = markdownToFlex(ast);
    if (flex.length > 0) return flex;
  }
  return splitText(markdownToLineText(markdown)).map((text) => lineText(text));
}

/** A card with the quotation's number and total, and a button that opens its PDF. */
function documentCard(document: IssuedDocument): LineOutboundMessage {
  const open = new URL(document.url);
  // Open in the phone's browser, which can save and share the PDF, not in LINE's own.
  open.searchParams.set("openExternalBrowser", "1");
  return lineFlex(
    caption(document),
    flexBubble({
      body: [
        flexText("ใบเสนอราคา", { weight: "bold", size: "lg" }),
        flexText(`เลขที่ ${document.quoteNo}`, { size: "sm", color: "#555555" }),
        ...(document.customerName ? [flexText(`ลูกค้า ${document.customerName}`, { size: "sm", color: "#555555" })] : []),
        flexText(`ยอดรวม ${document.grandTotal} บาท`, { weight: "bold", size: "md", margin: "md" }),
        flexText("รวมภาษีมูลค่าเพิ่มแล้ว", { size: "xs", color: "#888888" }),
      ],
      footer: [flexButton(uriAction("เปิดใบเสนอราคา (PDF)", open.href), "primary")],
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// The channel.

export default defineChannel<LineState, { state: LineState }>({
  state: INITIAL,
  // Handlers read and change `ctx.channel.state`; eve saves the changes with the session.
  context: (state) => ({ state }),

  // Each webhook passes its reply token and conversation along with the message.
  deliver(payload, channel) {
    if (payload.state) Object.assign(channel.state, payload.state);
  },

  routes: [
    POST(LINE_WEBHOOK_PATH, async (request, { from }) => {
      const secret = process.env.LINE_CHANNEL_SECRET?.trim();
      if (!secret || !process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim()) {
        return new Response("LINE is not configured.", { status: 503 });
      }
      const body = await request.text();
      if (!verifySignature(secret, body, request.headers.get("x-line-signature"))) {
        return new Response("Bad signature.", { status: 401 });
      }

      const { events = [] } = JSON.parse(body) as { events?: LineEvent[] };
      for (const event of events) {
        if (event.mode === "standby") continue;
        const source = from(addressOf(event.source));
        const auth = lineAuth(event.source.userId);
        const state: Partial<LineState> = {
          to: targetOf(event.source),
          kind: event.source.type,
          replyToken: event.replyToken ?? null,
          replyTokenAt: event.replyToken ? event.timestamp : null,
        };
        const idempotencyKey = `line:${event.webhookEventId}`;

        if (event.type === "message" && event.message?.type === "text" && event.message.text) {
          // In a group or room, the bot reads only messages that mention it.
          const mentioned = event.message.mention?.mentionees?.some((m) => m.isSelf) === true;
          if (event.source.type !== "user" && !mentioned) continue;
          await source.send(event.message.text, { auth, idempotencyKey, state, title: "LINE" });
        } else if (event.type === "postback" && event.postback) {
          const answer = ANSWER.exec(event.postback.data);
          if (!answer) continue;
          try {
            await source.respond([{ interactionId: answer[1], optionId: answer[2] }], { auth, idempotencyKey, state });
          } catch (error) {
            // The conversation ended or moved on: say so with this event's own reply token.
            console.warn("[line] a button press found nothing waiting", error);
            await post({ ...INITIAL, ...state }, [lineText("คำขอนี้ไม่รออยู่แล้ว ส่งข้อความใหม่เพื่อเริ่มต่อได้เลยครับ")]);
          }
        }
      }
      return new Response("ok");
    }),
  ],

  events: {
    // LINE's loading dots while the agent works, in one-to-one chats (LINE shows them nowhere else).
    "turn.started"(_event, ctx) {
      const { state } = ctx.channel;
      if (state.kind !== "user" || !state.to) return;
      ctx.waitUntil(
        requestLineApi(api(), "/v2/bot/chat/loading/start", { body: { chatId: state.to, loadingSeconds: 20 } }).catch(
          (error) => console.warn("[line] loading animation failed", error),
        ),
      );
    },

    // An approval or a question with options: a card with one button per option.
    async "interaction.opened"(event, ctx) {
      const { interactionId, request } = event.data;
      const options = request.options ?? [];
      const buttons = options.slice(0, 4).map((option, index) =>
        flexButton(
          postbackAction((OPTION_LABELS[option.id] ?? option.label).slice(0, 40), `eve:${interactionId}:${option.id}`, {
            displayText: OPTION_LABELS[option.id] ?? option.label,
          }),
          index === 0 ? "primary" : "secondary",
        ),
      );
      const body = [
        ...(request.title ? [flexText(request.title, { weight: "bold" })] : []),
        flexText(request.prompt, { size: "sm" }),
        ...(request.link ? [flexButton(uriAction((request.link.label ?? "เปิดลิงก์").slice(0, 40), request.link.url), "link")] : []),
      ];
      await post(ctx.channel.state, [lineFlex(request.prompt.slice(0, 400), flexBubble({ body, footer: buttons }))]);
    },

    // An issued quotation: keep its PDF card for the reply that follows.
    "call.settled"(event, ctx) {
      const document = issuedDocument(ctx.view, event.data.callId);
      if (document) ctx.channel.state.document = document;
    },

    // The agent's reply, with the quotation card after it when one is waiting.
    async "content.completed"(event, ctx) {
      const { kind, phase, value } = event.data;
      // Narration is text written before a tool call; only the turn's reply is posted.
      if (kind !== "text" || phase === "narration" || typeof value !== "string" || !value) return;
      const { state } = ctx.channel;
      const messages = render(value);
      if (state.document) {
        messages.push(documentCard(state.document));
        state.document = null;
      }
      await post(state, messages);
    },

    // A card still waiting when the turn ends (the agent wrote no reply) goes out on its own.
    async "turn.settled"(_event, ctx) {
      const { state } = ctx.channel;
      if (!state.document) return;
      const card = documentCard(state.document);
      state.document = null;
      await post(state, [card]);
    },
  },
});
