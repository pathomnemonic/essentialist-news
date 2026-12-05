/**
 * stripe-webhook: turns a paid Stripe invoice into Pro on the reader's account.
 *
 * Flow: the Pro page sends a signed in reader to a Stripe Payment Link with
 * client_reference_id = their user id. checkout.session.completed links the Stripe
 * customer to that user; invoice.paid grants Pro for the period (idempotent by event
 * id); a refund or dispute revokes it. Cancelling needs no event: Pro simply ends on
 * the date already granted.
 *
 * Secrets (function secrets, never in the repo): STRIPE_WEBHOOK_SECRET,
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the platform provides the last two).
 * Deploy with JWT verification OFF: Stripe signs the request, and the signature
 * check below is the gate. See monetization-build-2026-12-05.md.
 */
import { planAction } from "./actions.js";
import { verifyStripeSignature } from "./verify.js";

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function rpc(name: string, args: Record<string, unknown>): Promise<Response> {
  const base = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Content-Profile": "slow_news",
    },
    body: JSON.stringify(args),
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405, { error: "POST only" });
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return reply(503, { error: "not configured" });
  const payload = await req.text();
  const ok = await verifyStripeSignature(payload, req.headers.get("stripe-signature") ?? "", secret);
  if (!ok) return reply(400, { error: "bad signature" });

  const event = JSON.parse(payload);
  const action = planAction(event);
  if (!action) return reply(200, { ignored: event.type });

  let res: Response;
  if (action.kind === "link") {
    res = await rpc("stripe_link_customer", { p_customer: action.customer, p_user: action.user_id });
  } else if (action.kind === "grant") {
    res = await rpc("stripe_grant", { p_event_id: event.id, p_customer: action.customer, p_days: action.days });
  } else {
    res = await rpc("stripe_revoke", { p_event_id: event.id, p_customer: action.customer });
  }
  // A non 2xx makes Stripe retry, which is safe: every rpc is idempotent.
  return res.ok ? reply(200, { done: action.kind }) : reply(500, { error: await res.text() });
});
