"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/dal";
import { runAgent } from "@/lib/agent";

export type AskState = { reply: string; error?: string } | null;

export async function askAgent(_prevState: AskState, formData: FormData): Promise<AskState> {
  const user = await requireUser();
  const message = String(formData.get("message") ?? "").trim();

  if (!message) {
    return { reply: "", error: "Type a request first." };
  }

  const { reply } = await runAgent(user.id, message);

  // The assistant may have just placed a real order — refresh anywhere the
  // balance or order history is shown, same as the cart/buy-now flows do.
  revalidatePath("/catalogue");
  revalidatePath("/cart");
  revalidatePath("/orders");

  return { reply };
}
