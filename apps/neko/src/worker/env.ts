export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SHEET_ID: string;
  ALLOWED_EMAILS: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_SERVICE_ACCOUNT_JSON: string;
  SESSION_SECRET: string;
  /** Web Push (RFC 8292): public key goes to browsers; the private key is a Worker secret. */
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  /** Sentry project key (public by design); empty turns error reporting off. */
  SENTRY_DSN?: string;
  /** Android app id, published in assetlinks.json so the app can use this site's passkeys. */
  ANDROID_PACKAGE?: string;
  /** SHA-256 fingerprints of the app's signing certificates, comma-separated. */
  ANDROID_CERT_SHA256?: string;
  /** Meu Pluggy application keys (Worker secrets); absent, Open Finance stays off. */
  PLUGGY_CLIENT_ID?: string;
  PLUGGY_CLIENT_SECRET?: string;
  /** Sent back by Pluggy in a header on every webhook, proving the call came from it. */
  PLUGGY_WEBHOOK_SECRET?: string;
  /** This site's public origin, for the webhook address registered at Pluggy. */
  SITE_URL?: string;
  /** Key of the neko-writer account (Editor of the sheet); absent, Neko writes nothing. */
  NEKO_WRITER_SERVICE_ACCOUNT_JSON?: string;
  /** Key of the Console workspace "mia" (US$ 80 limit); absent, Mia stays off. */
  ANTHROPIC_API_KEY?: string;
  /** Bearer token of Mia 2's agent for the read-only tools at /api/mcp; absent, the route is off. */
  MIA_MCP_TOKEN?: string;
  /** ElevenLabs key for "Ouvir", Mia's voice; absent, the button is not there. */
  ELEVENLABS_API_KEY?: string;
  /** Bearer token of the script that sends the bank's bill PDF from the owner's e-mail. */
  STATEMENT_INBOX_TOKEN?: string;
  /** Passwords the banks lock the bill PDF with, comma-separated; absent, a locked bill is not read. */
  STATEMENT_PDF_PASSWORDS?: string;
  /** Domains of the billers whose e-mailed bills fatura@ keeps (light, phone), comma-separated. */
  BILL_SENDERS?: string;
  /** Workers rate limiting for sign-in routes; absent in tests and local dev. */
  AUTH_LIMIT?: RateLimit;
}

export type AppEnv = { Bindings: Env; Variables: { email: string; session: string } };
