import { requireUser } from "@/lib/dal";
import { Nav } from "@/components/Nav";
import { AskForm } from "./AskForm";

export const metadata = { title: "Ask — Hearth & Grain" };

export default async function AssistantPage() {
  const user = await requireUser();

  return (
    <>
      <Nav user={user} current="assistant" />

      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          Ask the shop
        </h1>
        <p className="mt-1 text-brand-700/80">
          Type what you&apos;re after in plain English. The assistant can
          look through the catalogue, check your balance, and place a real
          order for you — it isn&apos;t a demo, so anything it buys really
          charges your balance.
        </p>

        <div className="mt-6">
          <AskForm />
        </div>
      </main>
    </>
  );
}
