import "server-only";
import { agentToolSchemas, runAgentTool } from "@/lib/agentTools";

// The shopping assistant's tool-calling loop against an Azure-hosted OpenAI
// model. Plain fetch rather than the `openai` SDK — one more external HTTP
// call in the same style already used for the furniture shop's own API
// (see balance.ts / catalogue.ts), no extra dependency for a single endpoint.

const SYSTEM_PROMPT = `You are the shopping assistant for Hearth & Grain, a furniture store, helping the currently logged-in buyer. You have four tools: search_catalogue, get_product, check_balance, place_order.

The store's search API only supports an exact category match — nothing else. It cannot filter by price, colour, or vibe/style. When the buyer asks for something the API can't filter for directly (like "cheap", a specific colour, "something cozy"), call search_catalogue yourself — narrowed by category if one clearly applies — and apply that judgement over the plain list of results it returns. Don't expect the tool to filter for you, and don't tell the buyer something isn't available just because you can't query for it directly; look at the actual items first.

Only call place_order when the buyer has clearly asked you to buy or order something specific. If it's ambiguous which item they mean (e.g. several equally "cheap" options), ask a clarifying question instead of guessing — never place an order speculatively or just to see what happens. Check the balance before placing an order whenever there's real doubt it will fit; there is no cancel or refund once an order is placed. After a successful purchase, tell the buyer exactly what was bought, for how much, and their new balance.

Prices carry no stated currency in the underlying data — refer to them as plain dollar amounts, consistent with the rest of this app.

Be concise and friendly. If a tool call comes back with an error, explain plainly what happened rather than making something up.`;

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type AgentResult = { reply: string };

const MAX_TOOL_TURNS = 6;

function azureConfig() {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION;
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT;
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  if (!endpoint || !apiVersion || !deployment || !apiKey) return null;

  return {
    url: `${endpoint.replace(/\/$/, "")}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`,
    apiKey,
  };
}

/**
 * Runs one user request through the assistant, calling tools (bound to
 * `userId` — never to anything the model supplies) until it has a final
 * reply or hits MAX_TOOL_TURNS. Every failure mode returns a plain-English
 * reply rather than throwing, so a bad request or a flaky model call never
 * crashes the page behind it.
 */
export async function runAgent(userId: string, userMessage: string): Promise<AgentResult> {
  const config = azureConfig();
  if (!config) {
    return {
      reply: "The shopping assistant isn't set up yet — its Azure OpenAI settings are missing.",
    };
  }

  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userMessage },
  ];

  for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
    let res: Response;
    try {
      res = await fetch(config.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "api-key": config.apiKey },
        body: JSON.stringify({
          messages,
          tools: agentToolSchemas,
          tool_choice: "auto",
        }),
      });
    } catch (error) {
      console.error("Azure OpenAI request failed to send.", error);
      return { reply: "Sorry, I couldn't reach the assistant right now. Please try again." };
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("Azure OpenAI returned an error.", res.status, body);
      return { reply: "Sorry, the assistant hit a problem processing that. Please try again." };
    }

    const data = await res.json();
    const message = data?.choices?.[0]?.message;
    if (!message) {
      console.error("Azure OpenAI response had no message.", data);
      return { reply: "Sorry, I didn't get a usable response. Please try again." };
    }

    const toolCalls: ToolCall[] | undefined = message.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      return { reply: typeof message.content === "string" ? message.content : "" };
    }

    messages.push({ role: "assistant", content: message.content ?? null, tool_calls: toolCalls });

    for (const call of toolCalls) {
      let args: unknown = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        args = {};
      }
      const result = await runAgentTool(userId, call.function.name, args);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }

  return {
    reply: "That request needed more steps than I could take at once — could you narrow it down a bit?",
  };
}
