/**
 * digest-mailer: the digest sender's home on the Supabase stack.
 *
 * Owner ruling, 2026-12-01: digest mail is sent by Brevo, called
 * from here, on the Supabase side; the API key is the BREVO_API_KEY
 * function secret, set when the owner's Brevo signup completes. The
 * pipeline's digest runner (app/src/pipeline/digest_send.py)
 * computes who is due and renders the newsletter; this function is
 * the send itself, behind the one transport interface in
 * transport.ts (which also carries the honest limits of the
 * alternatives).
 *
 * Callers: server side only. The Authorization header must carry
 * the project's service role key (or DIGEST_MAILER_SECRET when set);
 * the function is deployed with JWT verification off because this
 * check is the gate, and it is not optional.
 *
 * A POST of {"probe": true} answers configuration only: 200 with
 * the configured transport's name, or 503 with the reason. The
 * runner probes before a run so a not yet configured project is a
 * plain spoken no op, never a pile of failed sends.
 */

import { createTransport, type MailMessage } from "./transport.ts";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function authorized(req: Request): boolean {
  const expected =
    Deno.env.get("DIGEST_MAILER_SECRET") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    "";
  if (!expected) return false;
  const header = req.headers.get("Authorization") ?? "";
  return header === `Bearer ${expected}`;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return json(405, { error: "POST only" });
  }
  if (!authorized(req)) {
    return json(401, { error: "unauthorized" });
  }
  let raw: Record<string, unknown>;
  try {
    raw = await req.json();
  } catch {
    return json(400, { error: "body must be JSON" });
  }
  if (raw.probe === true) {
    try {
      const transport = createTransport((name) => Deno.env.get(name));
      return json(200, { configured: true, transport: transport.name });
    } catch (err) {
      return json(503, {
        configured: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  const msg: MailMessage = {
    to: String(raw.to ?? ""),
    subject: String(raw.subject ?? ""),
    html: String(raw.html ?? ""),
    text: String(raw.text ?? ""),
  };
  if (!msg.to || !msg.subject || (!msg.html && !msg.text)) {
    return json(400, { error: "to, subject, and html or text are required" });
  }
  try {
    const transport = createTransport((name) => Deno.env.get(name));
    const result = await transport.send(msg);
    return json(200, { id: result.id });
  } catch (err) {
    // Loud by design: a refused or failed send is a 502 with the
    // reason, never a quiet 200. The runner logs it as failed and
    // the reader stays due.
    return json(502, { error: err instanceof Error ? err.message : String(err) });
  }
});
