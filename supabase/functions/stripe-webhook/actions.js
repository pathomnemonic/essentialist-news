// What a Stripe event means for Pro. Pure: event in, one action (or null) out.
// Days carry a small grace (a late renewal never cuts a reader off mid day).
export const MONTH_DAYS = 33;
export const YEAR_DAYS = 370;

export function planAction(event) {
  const obj = event && event.data && event.data.object;
  if (!obj) return null;
  switch (event.type) {
    case "checkout.session.completed": {
      // The Payment Link carries the signed in user's id as client_reference_id.
      if (!obj.client_reference_id || !obj.customer) return null;
      return { kind: "link", customer: obj.customer, user_id: obj.client_reference_id };
    }
    case "invoice.paid": {
      if (!obj.customer || !(obj.amount_paid > 0)) return null;
      const line = obj.lines && obj.lines.data && obj.lines.data[0];
      const interval = line && line.price && line.price.recurring && line.price.recurring.interval;
      const days = interval === "year" ? YEAR_DAYS : interval === "month" ? MONTH_DAYS : 0;
      return days ? { kind: "grant", customer: obj.customer, days } : null;
    }
    case "charge.refunded":
    case "charge.dispute.created":
      return obj.customer ? { kind: "revoke", customer: obj.customer } : null;
    default:
      return null;
  }
}
