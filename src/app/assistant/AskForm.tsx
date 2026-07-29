"use client";

import { useActionState } from "react";
import { askAgent } from "@/lib/agentActions";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * The shopping assistant's text box. One request in, one reply back — no
 * conversation memory between asks, so each request stands on its own.
 * A reply that resulted in a real purchase reads the same as any other;
 * the assistant is asked to always state the price and new balance.
 */
export function AskForm() {
  const [state, formAction] = useActionState(askAgent, null);

  return (
    <div className="space-y-4">
      <form action={formAction} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          name="message"
          placeholder="e.g. Find me a cheap black bar stool and buy it"
          className="flex-1 rounded-lg border border-brand-200 px-3 py-2 text-sm text-brand-900 placeholder:text-brand-400 focus:border-brand-500 focus:outline-none"
          required
        />
        <SubmitButton
          pendingLabel="Thinking…"
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          Ask
        </SubmitButton>
      </form>

      {state?.error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
        >
          {state.error}
        </p>
      )}

      {state?.reply && (
        <div
          role="status"
          className="whitespace-pre-wrap rounded-xl border border-brand-200 bg-white p-4 text-sm leading-relaxed text-brand-900"
        >
          {state.reply}
        </div>
      )}
    </div>
  );
}
