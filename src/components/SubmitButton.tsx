"use client";

import { useFormStatus } from "react-dom";

/**
 * A submit button that disables itself and shows alternate text while its form
 * is in flight. Stops double-clicks turning into duplicate orders.
 *
 * Must be rendered inside the <form> it belongs to — that's how useFormStatus
 * knows which submission to watch.
 */
export function SubmitButton({
  children,
  pendingLabel = "Working…",
  className = "",
  disabled = false,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={`disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
