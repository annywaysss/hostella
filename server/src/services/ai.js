import crypto from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "../config/env.js";
import { getOrSet } from "./cache.js";
import { CATEGORIES, PRIORITIES } from "../models/Complaint.js";

const client = env.anthropicKey ? new Anthropic({ apiKey: env.anthropicKey }) : null;
export const aiEnabled = Boolean(client);

const hash = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 32);

async function ask(system, user, maxTokens = 400, history = []) {
  const res = await client.messages.create({
    model: env.aiModel,
    max_tokens: maxTokens,
    system,
    messages: [...history, { role: "user", content: user }],
  });
  return res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

/* ---------- Complaint triage ---------- */

const RULES = [
  { re: /(leak|flood|burst|no water|water)/i, category: "water" },
  { re: /(spark|short circuit|shock|fan|light|bulb|power|electric|socket)/i, category: "electricity" },
  { re: /(wifi|wi-fi|internet|network|router)/i, category: "wifi" },
  { re: /(dirty|clean|garbage|smell|toilet|washroom|bathroom)/i, category: "cleaning" },
  { re: /(bed|chair|table|cupboard|door|window|lock|furniture)/i, category: "furniture" },
  { re: /(mess|food|meal|breakfast|lunch|dinner)/i, category: "mess" },
  { re: /(theft|stole|stolen|steal|thief|robb|harass|ragging|fight|stranger|unsafe|fire)/i, category: "security" },
];
const URGENT = /(fire|spark|shock|short circuit|flood|burst|theft|stole|stolen|steal|thief|robb|harass|ragging|injur|emergency)/i;
const HIGH = /(no water|no power|not working|broken|leak|urgent)/i;

function classifyWithRules(text) {
  const rule = RULES.find((r) => r.re.test(text));
  const priority = URGENT.test(text) ? "urgent" : HIGH.test(text) ? "high" : "medium";
  return {
    category: rule?.category || "other",
    priority,
    summary: text.slice(0, 120),
    classifiedBy: "rules",
  };
}

/** Classify a complaint with Claude; fall back to keyword rules on any failure. */
export async function classifyComplaint(title, description = "") {
  const text = `${title}. ${description}`.trim();
  if (!client) return classifyWithRules(text);

  try {
    return await getOrSet(`ai:classify:${hash(text)}`, 3600, async () => {
      const out = await ask(
        `You triage hostel maintenance complaints. Reply with ONLY compact JSON:
{"category": one of ${JSON.stringify(CATEGORIES)}, "priority": one of ${JSON.stringify(PRIORITIES)}, "summary": "max 15 words"}.
Use "urgent" only for safety risks (fire, sparks, flooding, harassment, theft).`,
        text,
        200
      );
      const json = JSON.parse(out.match(/\{[\s\S]*\}/)[0]);
      if (!CATEGORIES.includes(json.category) || !PRIORITIES.includes(json.priority)) {
        throw new Error("model returned invalid labels");
      }
      return { ...json, classifiedBy: "ai" };
    });
  } catch (e) {
    console.error("AI classify failed, using rules:", e.message);
    return classifyWithRules(text);
  }
}

/* ---------- Hostel assistant chatbot ---------- */

const HOSTEL_INFO = `Hostel rules and info:
- Gate closes at 10:00 PM. Late entry needs an approved outpass.
- Outpass: apply from the Outpass screen; warden approves or rejects. Overdue returns are flagged automatically.
- Mess timings: breakfast 7:30-9:30, lunch 12:30-2:30, snacks 5:00-6:00, dinner 7:30-9:30.
- Visitors allowed 4:00-7:00 PM in the common room only.
- Monthly fee is due by the 10th. Late fees may apply.
- Quiet hours 11:00 PM - 6:00 AM. No cooking appliances in rooms.
- Raise maintenance issues from the Complaints screen; urgent issues are prioritised.
- Emergency: contact the warden or security desk immediately.`;

/**
 * No API key: answer from the hostel info by keyword matching, so the chat is still
 * useful. Picks the rule line sharing the most words with the question.
 */
export function answerFromRules(question) {
  const STOP = new Set("the and for are can how what when does you was with from this that not any all our may who why will have has get need please about tell there their its".split(" "));
  const words = (s) =>
    (s.toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.replace(/(ing|es|s|ed)$/, ""));
  const asked = words(question);
  // "visit" should match "visitors": allow prefix matches between longer words
  const same = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
  let best = null;
  let bestScore = 0;
  for (const line of HOSTEL_INFO.split("\n").filter((l) => l.startsWith("- "))) {
    const score = words(line).filter((w) => asked.some((a) => same(a, w))).length;
    if (score > bestScore) {
      best = line.slice(2);
      bestScore = score;
    }
  }
  if (best) return `${best}\n\n(Tip: add an ANTHROPIC_API_KEY on the server for full AI answers.)`;
  return "I can answer questions about gate timings, mess timings, visitors, fees, outpasses and quiet hours. For anything else, please contact the warden. (Full AI answers need an ANTHROPIC_API_KEY on the server.)";
}

const CHAT_SYSTEM = (context) =>
  `You are Hostella's assistant for students living in a college hostel. You can help with ANY question: studies, coding, exams, careers, health and wellbeing, cooking, money, general knowledge, writing, and everyday life. Be clear, accurate and concise, and use short lists or code blocks when they help. If you are unsure, say so instead of guessing.

For questions about THIS hostel (rules, timings, fees, mess, visitors, outpass), use the facts below and don't invent anything; if the facts don't cover it, tell the student to ask the warden. For medical, legal or emergency situations give basic safe guidance and point to a professional or the warden.

${HOSTEL_INFO}
${context}`;

export async function hostelChat(question, context = "", history = []) {
  if (!client) return answerFromRules(question);
  const run = () => ask(CHAT_SYSTEM(context), question, 900, history);
  // Only single questions are cached; follow-ups depend on the conversation
  if (history.length) return run();
  return getOrSet(`ai:chat:${hash(question + context)}`, 600, run);
}

/* ---------- Weekly warden digest ---------- */

export async function weeklySummary(stats) {
  const plain = `Complaints this week: ${stats.complaintsTotal} (by category: ${JSON.stringify(stats.byCategory)}). Still open: ${stats.open}. Urgent: ${stats.urgent}. Outpasses: ${stats.outpasses}, overdue: ${stats.overdue}. Fees pending: ${stats.feesPending}.`;
  if (!client) return plain;
  try {
    return await ask(
      "You write a short weekly digest for a hostel warden. 4-6 bullet points: highlight recurring problems, anything risky, and one suggested action. Plain text.",
      plain,
      400
    );
  } catch (e) {
    console.error("AI summary failed:", e.message);
    return plain;
  }
}
