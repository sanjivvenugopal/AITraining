"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/dal";
import { createSession, destroySession } from "@/lib/session";
import { formatMoney } from "@/lib/money";

// Everything that changes data lives here.
//
// These functions are reachable over the network, exactly like a public API —
// hiding a button in the UI does not stop someone calling the action directly.
// So every one of them starts by establishing who the caller is, and the budget
// rule is enforced here rather than in any page.

export type FormState = { error: string } | null;

const MAX_QUANTITY = 99;

// -- Authentication ---------------------------------------------------------

export async function login(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Enter both your email and password." };
  }

  const user = await db.user.findUnique({ where: { email } });

  // One message for "no such email" and "wrong password" alike. Distinguishing
  // them would let a stranger discover which email addresses have accounts.
  //
  // When the email is unknown there is no stored hash to check, so compare
  // against a dummy hash anyway. That keeps the response time roughly equal
  // either way, instead of leaking the answer through how fast we reply.
  const hash = user?.passwordHash ?? "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";
  const passwordMatches = await bcrypt.compare(password, hash);

  if (!user || !passwordMatches) {
    return { error: "That email and password don't match an account." };
  }

  await createSession(user.id);
  redirect("/catalogue");
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}

// -- Cart -------------------------------------------------------------------

export async function addToCart(formData: FormData): Promise<void> {
  const user = await requireUser();
  const productId = String(formData.get("productId") ?? "");
  if (!productId) return;

  // Confirm the product actually exists rather than trusting the submitted id.
  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true, inStock: true },
  });
  if (!product || !product.inStock) return;

  const existing = await db.cartItem.findUnique({
    where: { userId_productId: { userId: user.id, productId } },
    select: { quantity: true },
  });

  await db.cartItem.upsert({
    where: { userId_productId: { userId: user.id, productId } },
    update: { quantity: Math.min(MAX_QUANTITY, (existing?.quantity ?? 0) + 1) },
    create: { userId: user.id, productId, quantity: 1 },
  });

  revalidatePath("/catalogue");
  revalidatePath("/cart");
}

export async function setCartQuantity(formData: FormData): Promise<void> {
  const user = await requireUser();
  const productId = String(formData.get("productId") ?? "");
  const quantity = Number(formData.get("quantity"));

  if (!productId || !Number.isInteger(quantity)) return;

  // Dropping to zero (or below) means "remove it".
  if (quantity <= 0) {
    await db.cartItem.deleteMany({ where: { userId: user.id, productId } });
  } else {
    await db.cartItem.updateMany({
      where: { userId: user.id, productId },
      data: { quantity: Math.min(MAX_QUANTITY, quantity) },
    });
  }

  revalidatePath("/catalogue");
  revalidatePath("/cart");
}

export async function removeFromCart(formData: FormData): Promise<void> {
  const user = await requireUser();
  const productId = String(formData.get("productId") ?? "");
  if (!productId) return;

  // Scoped to this user's own rows, so a guessed id can't delete anyone else's.
  await db.cartItem.deleteMany({ where: { userId: user.id, productId } });

  revalidatePath("/catalogue");
  revalidatePath("/cart");
}

// -- Orders -----------------------------------------------------------------

export async function placeOrder(
  _prevState: FormState,
  _formData: FormData,
): Promise<FormState> {
  const user = await requireUser();

  const cart = await db.cartItem.findMany({
    where: { userId: user.id },
    include: { product: true },
  });

  if (cart.length === 0) {
    return { error: "Your cart is empty." };
  }

  const outOfStock = cart.filter((item) => !item.product.inStock);
  if (outOfStock.length > 0) {
    return {
      error: `${outOfStock[0].product.name} is no longer available. Remove it to continue.`,
    };
  }

  // Price comes from the database, never from the submitted form, so the total
  // can't be talked down by editing the page.
  const totalCents = cart.reduce(
    (sum, item) => sum + item.product.priceCents * item.quantity,
    0,
  );

  let orderId: number;
  try {
    orderId = await db.$transaction(async (tx) => {
      // Re-check the budget inside the transaction. Checking beforehand would
      // leave a gap in which a second, simultaneous order could also pass.
      const { _sum } = await tx.order.aggregate({
        where: { userId: user.id },
        _sum: { totalCents: true },
      });
      const remainingCents = user.budgetCents - (_sum.totalCents ?? 0);

      if (totalCents > remainingCents) {
        throw new BudgetExceeded(totalCents, remainingCents);
      }

      const order = await tx.order.create({
        data: {
          userId: user.id,
          totalCents,
          items: {
            create: cart.map((item) => ({
              productId: item.productId,
              // Copied in, so editing the catalogue later can't rewrite history.
              productName: item.product.name,
              quantity: item.quantity,
              unitPriceCents: item.product.priceCents,
            })),
          },
        },
        select: { id: true },
      });

      await tx.cartItem.deleteMany({ where: { userId: user.id } });
      return order.id;
    });
  } catch (error) {
    if (error instanceof BudgetExceeded) {
      return {
        error: `This order is ${formatMoney(
          error.totalCents - error.remainingCents,
        )} over your remaining budget of ${formatMoney(error.remainingCents)}.`,
      };
    }
    throw error;
  }

  revalidatePath("/catalogue");
  revalidatePath("/cart");
  revalidatePath("/orders");
  redirect(`/orders?placed=${orderId}`);
}

class BudgetExceeded extends Error {
  constructor(
    readonly totalCents: number,
    readonly remainingCents: number,
  ) {
    super("Order exceeds remaining budget");
  }
}
