import "server-only";
import { CATEGORY_STYLE } from "@/lib/catalogue-mapping";
import { getLiveBalanceCents } from "@/lib/balance";
import { chargeAndRecordOrder } from "@/lib/orders";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";

// The four tools behind the shopping assistant (src/lib/agent.ts), wrapping
// the furniture shop's own API. Each `description` is what the model sees —
// it has to be honest about what the underlying API can and can't do, or the
// model will confidently try things (like asking the API to filter by price)
// that don't exist. See the design notes this was built from for the full
// reasoning behind each one.
//
// Every tool here acts on THE CURRENT LOGGED-IN BUYER ONLY. `userId` is bound
// once per request by the caller (agent.ts, from requireUser()) — it is never
// a model-fillable argument. The shop API itself doesn't verify that the
// caller of GET /users/{user_id} or POST /orders is that user_id (the API
// key alone grants access), so if user_id were an LLM-controllable parameter
// a manipulated prompt could read or spend against a *different* buyer's
// account just by naming their id. Binding it server-side is what prevents
// that, not anything the model is told.

const API_BASE = "https://day1.training.cognitivo.com.au";
const CATEGORIES = Object.keys(CATEGORY_STYLE);

function authHeaders(): Record<string, string> {
  return process.env.API_KEY ? { "x-api-key": process.env.API_KEY } : {};
}

type SourceProductFull = {
  item_id: string;
  product_name: string;
  price: number;
  category: string | null;
  width: number | null;
  height: number | null;
  depth: number | null;
  colours: string[] | null;
  colour_count: number | null;
  // Deliberately NOT in the type below returned to the model — see get_product.
  image_url?: string | null;
  image_mime_type?: string | null;
  link?: string | null;
};

/** Strips fields the model has no use for (a large embedded photo, a storefront link). */
function forModel(item: SourceProductFull) {
  const { image_url: _imageUrl, image_mime_type: _imageMimeType, link: _link, ...rest } = item;
  return rest;
}

export const agentToolSchemas = [
  {
    type: "function" as const,
    function: {
      name: "search_catalogue",
      description:
        "Browse products in one exact category from a fixed list, with pagination. " +
        "Does not support filtering by price, colour, or style/vibe — if the user " +
        "wants that, call this once (with or without a category) and judge which " +
        "returned items match yourself, over the plain results.",
      parameters: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: CATEGORIES,
            description:
              "Optional. Must be one of the exact category names — there is no partial or fuzzy match. Omit to browse across all categories.",
          },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            description: "Max items to return. Defaults to 30 — ask for more only if you need to compare a wider set.",
          },
          skip: {
            type: "integer",
            minimum: 0,
            description: "Items to skip, for paging past the first batch. Defaults to 0.",
          },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_product",
      description:
        "Fetch full details for one product using its exact item_id (e.g. from a prior " +
        "search_catalogue result). Not a name-based search — if you don't already have " +
        "the item_id, call search_catalogue first.",
      parameters: {
        type: "object",
        properties: {
          item_id: { type: "string", description: "The exact item_id to look up." },
        },
        required: ["item_id"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "check_balance",
      description:
        "Get the buyer's real, current balance right now. Always call this before " +
        "place_order to confirm the purchase will fit — the figure can go stale " +
        "immediately after, since nothing reserves funds between calls.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "place_order",
      description:
        "Place a real, immediate, irreversible charge against the buyer's balance for " +
        "one or more exact item_ids and quantities. There is no cancel or refund. If " +
        "any line item is invalid the whole order is rejected — none of it partially " +
        "goes through. Only call this when the user has clearly asked to buy or order " +
        "something specific — never speculatively, and never to test what would happen.",
      parameters: {
        type: "object",
        properties: {
          items: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                item_id: { type: "string" },
                quantity: { type: "integer", minimum: 1 },
              },
              required: ["item_id", "quantity"],
            },
          },
        },
        required: ["items"],
      },
    },
  },
];

export type AgentToolName = "search_catalogue" | "get_product" | "check_balance" | "place_order";

/**
 * Runs one tool call and returns a JSON-serializable result to feed back to
 * the model. Never throws for expected failure modes (bad item_id, API
 * unreachable) — those come back as a `{ error: string }` payload so the
 * model can react in its reply instead of the whole turn blowing up.
 */
export async function runAgentTool(
  userId: string,
  name: string,
  rawArgs: unknown,
): Promise<unknown> {
  const args = (rawArgs ?? {}) as Record<string, unknown>;

  try {
    switch (name as AgentToolName) {
      case "search_catalogue": {
        const category = typeof args.category === "string" ? args.category : undefined;
        const limit = typeof args.limit === "number" ? Math.min(args.limit, 100) : 30;
        const skip = typeof args.skip === "number" ? args.skip : 0;

        const url = new URL(`${API_BASE}/catalogue/search-index`);
        if (category) url.searchParams.set("category", category);
        url.searchParams.set("limit", String(limit));
        url.searchParams.set("skip", String(skip));

        const res = await fetch(url, { headers: authHeaders(), cache: "no-store" });
        if (!res.ok) {
          return { error: `The catalogue search API returned an error (status ${res.status}).` };
        }
        const items: SourceProductFull[] = await res.json();
        return { items: items.map(forModel), count: items.length };
      }

      case "get_product": {
        const itemId = typeof args.item_id === "string" ? args.item_id : "";
        if (!itemId) return { error: "item_id is required." };

        const res = await fetch(`${API_BASE}/catalogue/${encodeURIComponent(itemId)}`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        if (res.status === 404) {
          return { error: `No product found with item_id '${itemId}'.` };
        }
        if (!res.ok) {
          return { error: `The catalogue API returned an error (status ${res.status}).` };
        }
        const item: SourceProductFull = await res.json();
        return forModel(item);
      }

      case "check_balance": {
        const balanceCents = await getLiveBalanceCents();
        if (balanceCents === null) {
          return { error: "Couldn't reach the balance API right now." };
        }
        return { balance: formatMoney(balanceCents) };
      }

      case "place_order": {
        const items = Array.isArray(args.items) ? args.items : [];
        if (items.length === 0) {
          return { error: "items must be a non-empty array of { item_id, quantity }." };
        }

        // Look up names/prices locally (for the receipt) for any item this
        // app already knows about; unknown ones still get sent to the real
        // API — it's the actual source of truth on whether they exist.
        const productIds = items
          .map((item) => (item as { item_id?: unknown }).item_id)
          .filter((id): id is string => typeof id === "string");
        const knownProducts = await db.product.findMany({
          where: { id: { in: productIds } },
        });
        const knownById = new Map(knownProducts.map((p) => [p.id, p]));

        const lines = items.map((item) => {
          const { item_id: itemId, quantity } = item as { item_id: string; quantity: number };
          const known = knownById.get(itemId);
          return {
            productId: itemId,
            quantity,
            productName: known?.name ?? itemId,
            fallbackUnitPriceCents: known?.priceCents ?? 0,
          };
        });

        const result = await chargeAndRecordOrder(userId, lines);
        if (!result.ok) {
          return { error: result.error };
        }
        const balanceCents = await getLiveBalanceCents();
        return {
          success: true,
          orderId: result.orderId,
          newBalance: balanceCents === null ? null : formatMoney(balanceCents),
        };
      }

      default:
        return { error: `Unknown tool: ${name}` };
    }
  } catch (error) {
    console.error(`Agent tool "${name}" threw unexpectedly.`, error);
    return { error: "Something went wrong running that action. Please try again." };
  }
}
