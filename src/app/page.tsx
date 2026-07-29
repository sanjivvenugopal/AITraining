import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/dal";

// The root URL has no content of its own — it just points people at the right
// place depending on whether they're signed in.
export default async function HomePage() {
  const user = await getCurrentUser();
  redirect(user ? "/catalogue" : "/login");
}
