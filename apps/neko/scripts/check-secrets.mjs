// Runs before a deploy (package.json "deploy") and stops it when the live Worker lost a secret.
// `wrangler deploy` keeps secrets but says nothing about one that is gone: on 2026-12-21 an old copy
// of the project was deployed over this one, SHEET_ID and ALLOWED_EMAILS were lost, and three more
// deploys went out green while every signed-in call answered 500.
// Only names are read. Wrangler's own `secrets.required` would also check this, but a build with it
// copies the shell's keys of the same names into dist.
import { execFileSync } from "node:child_process";

const NEEDED = [
  "SHEET_ID",
  "ALLOWED_EMAILS",
  "GOOGLE_SERVICE_ACCOUNT_JSON",
  "NEKO_WRITER_SERVICE_ACCOUNT_JSON",
  "SESSION_SECRET",
  "VAPID_PRIVATE_KEY",
  "PLUGGY_CLIENT_ID",
  "PLUGGY_CLIENT_SECRET",
  "PLUGGY_WEBHOOK_SECRET",
  "ANTHROPIC_API_KEY",
  "MIA_MCP_TOKEN",
  "STATEMENT_PDF_PASSWORDS",
  "BILL_SENDERS",
];

const listed = JSON.parse(execFileSync("wrangler", ["secret", "list"], { encoding: "utf8" }));
const missing = NEEDED.filter((name) => !listed.some((s) => s.name === name));
if (missing.length > 0) {
  console.error(
    `The Worker has no secret named ${missing.join(", ")}. Nothing was deployed. Set each with \`wrangler secret put <NAME>\`; docs/operations.md says what they are.`,
  );
  process.exit(1);
}
