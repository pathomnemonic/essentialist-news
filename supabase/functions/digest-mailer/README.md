# digest-mailer (Supabase Edge Function)

The digest send itself, on the shared Supabase project
(`replaqmcwynrxclunkck`). The pipeline runner
(`app/src/pipeline/digest_send.py`) decides who is due and renders
the newsletter (app/src/pipeline/email_template.py); it invokes
this function once per reader digest, and probes it
(`{"probe": true}`) before a run to learn whether sending is
configured.

## Transport: Brevo, called from here

Owner ruling, 2026-12-01: Brevo is the sending service, confirmed
after a comparison (Resend free caps at 100 sends a day and wants
a verified domain; SES starts sandboxed; SendGrid has no real
free plan). Brevo free allows 300 sends a day; the pipeline's
coded ceiling is 280 (config.DIGEST_DAILY_SEND_CAP).

Secrets this function reads:

- `BREVO_API_KEY` — **the** secret. Set when the owner's Brevo
  signup (under the PathoMnemonic identity) completes. Until it
  exists, the probe answers 503 and the runner reports a plain
  not-configured no op; nothing is sent and nothing is written.
- `BREVO_SENDER_EMAIL` — the verified Brevo sender address.
- `BREVO_SENDER_NAME` — optional; defaults to the product name.

Alternate transport behind the same interface: the project's own
SMTP (Authentication -> SMTP in the dashboard), mirrored into
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`.
Selected only when no Brevo key is set.

Fallback note, documented only: Supabase's built in mailer sends
Auth mail only, at a documented **2 emails per hour across the
whole project**, to organization team addresses (Supabase docs,
checked 2026-12-01). It cannot carry digest mail and is not a
transport here.

Optional: `DIGEST_MAILER_SECRET` — when set, it replaces the
service role key as the caller credential.

## Deploy

Deployed through the Management API (the same surrogate route as
`~/workspace/daybench-tools/sb_driver.py`; multipart parts keyed
`file`), JWT verification off; the function's own service role
check is the gate.

## Switching providers later

Implement `MailTransport` (transport.ts) for the new service and
select it in `createTransport` by an environment setting. The
runner, the renderer, and the digest rules do not change.
