import test from "node:test";
import assert from "node:assert/strict";
import { sign, verifyStripeSignature } from "../../supabase/functions/stripe-webhook/verify.js";
import { planAction, MONTH_DAYS, YEAR_DAYS } from "../../supabase/functions/stripe-webhook/actions.js";

const SECRET = "whsec_test";
const NOW = 1_800_000_000;

test("a correctly signed, fresh payload verifies", async () => {
  const body = '{"id":"evt_1"}';
  const sig = await sign(SECRET, NOW, body);
  assert.equal(await verifyStripeSignature(body, `t=${NOW},v1=${sig}`, SECRET, NOW), true);
  assert.equal(await verifyStripeSignature(body, `t=${NOW},v1=bad,v1=${sig}`, SECRET, NOW), true, "any matching v1");
});

test("tampering, a wrong secret, a stale time and missing parts all fail", async () => {
  const body = '{"id":"evt_1"}';
  const sig = await sign(SECRET, NOW, body);
  assert.equal(await verifyStripeSignature(body + " ", `t=${NOW},v1=${sig}`, SECRET, NOW), false);
  assert.equal(await verifyStripeSignature(body, `t=${NOW},v1=${sig}`, "other", NOW), false);
  assert.equal(await verifyStripeSignature(body, `t=${NOW},v1=${sig}`, SECRET, NOW + 301), false);
  assert.equal(await verifyStripeSignature(body, "", SECRET, NOW), false);
  assert.equal(await verifyStripeSignature(body, `t=${NOW},v1=${sig}`, "", NOW), false);
});

const invoice = (interval, paid = 500) => ({
  type: "invoice.paid",
  data: { object: { customer: "cus_1", amount_paid: paid, lines: { data: [{ price: { recurring: { interval } } }] } } },
});

test("what each event means for Pro", () => {
  assert.deepEqual(
    planAction({ type: "checkout.session.completed", data: { object: { customer: "cus_1", client_reference_id: "u-1" } } }),
    { kind: "link", customer: "cus_1", user_id: "u-1" });
  assert.equal(planAction({ type: "checkout.session.completed", data: { object: { customer: "cus_1" } } }), null, "no user id, no link");
  assert.deepEqual(planAction(invoice("month")), { kind: "grant", customer: "cus_1", days: MONTH_DAYS });
  assert.deepEqual(planAction(invoice("year")), { kind: "grant", customer: "cus_1", days: YEAR_DAYS });
  assert.equal(planAction(invoice("month", 0)), null, "a free or zero invoice grants nothing");
  assert.equal(planAction(invoice("week")), null, "an unknown interval grants nothing");
  assert.deepEqual(planAction({ type: "charge.refunded", data: { object: { customer: "cus_1" } } }), { kind: "revoke", customer: "cus_1" });
  assert.equal(planAction({ type: "customer.created", data: { object: {} } }), null);
  assert.equal(planAction(null), null);
});
