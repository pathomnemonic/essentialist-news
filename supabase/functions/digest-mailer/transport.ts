/**
 * The digest mailer's one small transport interface, and the
 * implementations behind it.
 *
 * Primary (owner ruling, 2026-12-01): Brevo, called from here, on
 * the Supabase side. The owner confirmed Brevo after a comparison
 * (Resend free caps at 100 sends a day and wants a verified domain;
 * SES starts sandboxed; SendGrid has no real free plan). Brevo free
 * allows 300 sends a day; the pipeline's coded ceiling is 280. The
 * API key lives in this function's secrets as BREVO_API_KEY, set
 * when the owner's Brevo signup completes; the sender identity is
 * BREVO_SENDER_EMAIL / BREVO_SENDER_NAME. Switching providers later
 * is a new implementation behind createTransport, chosen by
 * settings, not a rebuild.
 *
 * Alternate: SMTP through the project's own mail configuration
 * (Authentication -> SMTP in the dashboard, mirrored into function
 * secrets, since functions cannot read Auth's SMTP settings).
 *
 * Fallback note, documented only: Supabase's built in mailer sends
 * Auth mail only (sign in, confirm, reset), at a documented 2
 * emails per hour project wide, to organization team addresses. It
 * cannot carry digest mail and is not a transport here.
 *
 * When nothing is configured, createTransport refuses loudly with
 * the reason; a silent no send is the one outcome this file exists
 * to prevent.
 */

import nodemailer from "npm:nodemailer@6.9.14";

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface MailTransport {
  readonly name: string;
  send(msg: MailMessage): Promise<{ id: string }>;
}

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";

class BrevoTransport implements MailTransport {
  readonly name = "brevo";
  constructor(
    private apiKey: string,
    private senderEmail: string,
    private senderName: string,
  ) {}

  async send(msg: MailMessage): Promise<{ id: string }> {
    const resp = await fetch(BREVO_URL, {
      method: "POST",
      headers: {
        "api-key": this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { email: this.senderEmail, name: this.senderName },
        to: [{ email: msg.to }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
      }),
    });
    if (!resp.ok) {
      const detail = (await resp.text()).slice(0, 300);
      throw new Error(
        `Brevo refused the send (HTTP ${resp.status}): ${detail}`,
      );
    }
    const payload = await resp.json().catch(() => ({}));
    return { id: payload.messageId ?? "" };
  }
}

interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

class ProjectSmtpTransport implements MailTransport {
  readonly name = "project-smtp";
  constructor(private cfg: SmtpConfig) {}

  async send(msg: MailMessage): Promise<{ id: string }> {
    const transporter = nodemailer.createTransport({
      host: this.cfg.host,
      port: this.cfg.port,
      secure: this.cfg.port === 465,
      auth: { user: this.cfg.user, pass: this.cfg.pass },
    });
    const info = await transporter.sendMail({
      from: this.cfg.from,
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    });
    return { id: info.messageId ?? "" };
  }
}

export function createTransport(
  getEnv: (name: string) => string | undefined,
): MailTransport {
  const brevoKey = getEnv("BREVO_API_KEY");
  if (brevoKey) {
    const senderEmail = getEnv("BREVO_SENDER_EMAIL");
    if (!senderEmail) {
      throw new Error(
        "Brevo is keyed but has no sender: set the BREVO_SENDER_EMAIL " +
          "function secret to the verified Brevo sender address.",
      );
    }
    return new BrevoTransport(
      brevoKey,
      senderEmail,
      getEnv("BREVO_SENDER_NAME") ?? "Essentialist News",
    );
  }
  const host = getEnv("SMTP_HOST");
  const from = getEnv("MAIL_FROM");
  if (host && from) {
    return new ProjectSmtpTransport({
      host,
      port: Number(getEnv("SMTP_PORT") ?? "587"),
      user: getEnv("SMTP_USER") ?? "",
      pass: getEnv("SMTP_PASS") ?? "",
      from,
    });
  }
  throw new Error(
    "digest mail is not configured: no BREVO_API_KEY function secret " +
      "yet (it is set when the owner's Brevo signup completes), and " +
      "no project SMTP is configured either. Supabase's built in " +
      "mailer cannot substitute: it sends Auth mail only, at a " +
      "documented 2 emails per hour project wide, to organization " +
      "team addresses.",
  );
}
