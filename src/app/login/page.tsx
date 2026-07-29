import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/dal";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in — Hearth & Grain" };

export default async function LoginPage() {
  // Already signed in? Skip straight past the login screen.
  if (await getCurrentUser()) redirect("/catalogue");

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">
            Hearth <span className="text-brand-600">&amp;</span> Grain
          </h1>
          <p className="mt-1 text-sm text-brand-600">Buyer portal</p>
        </div>

        <div className="rounded-xl border border-brand-200 bg-white p-6 shadow-sm">
          <LoginForm />
        </div>

        {/* Convenience for the demo — delete this block before real use. */}
        <p className="mt-4 rounded-lg bg-brand-100 px-3 py-2 text-center text-xs text-brand-700">
          Demo account is pre-filled:{" "}
          <span className="font-mono">buyer@example.com</span> /{" "}
          <span className="font-mono">password123</span>
        </p>
      </div>
    </main>
  );
}
