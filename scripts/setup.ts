// Human-run, once: allowlist the demo's EIP-712 verifying contract on the agent (1Claw blocks unknown domains by default).
import { VERIFYING_CONTRACT } from "../src/order.js";

const { ONECLAW_API_KEY, ONECLAW_AGENT_ID, ONECLAW_TOTP } = process.env;
if (!ONECLAW_API_KEY?.startsWith("1ck_") || !ONECLAW_AGENT_ID) throw new Error("Set ONECLAW_API_KEY (1ck_...) and ONECLAW_AGENT_ID in .env");
const api = (path: string, init: RequestInit = {}) =>
  fetch(`https://api.1claw.co/v1${path}`, { ...init, headers: { Authorization: `Bearer ${ONECLAW_API_KEY}`, "Content-Type": "application/json", ...init.headers } });

// Guardrail edits may need step-up auth: a 6-digit authenticator code exchanged for a single-use rat_ token.
let confirm: Record<string, string> = {};
if (ONECLAW_TOTP) {
  const r = await api("/auth/reauth/complete", { method: "POST", body: JSON.stringify({ method: "totp", purpose: "security.guardrail.edit", password: ONECLAW_TOTP }) });
  if (!r.ok) throw new Error(`re-auth failed (${r.status}): ${await r.text()}`);
  confirm = { "X-Auth-Confirm": ((await r.json()) as { reauth_token: string }).reauth_token };
}
// Objects keyed by verifying_contract: plain address strings parse but never match (1Claw's own 403 says so).
const res = await api(`/agents/${ONECLAW_AGENT_ID}`, { method: "PATCH", headers: confirm, body: JSON.stringify({ eip712_domain_allowlist: [{ verifying_contract: VERIFYING_CONTRACT }] }) });
if (!res.ok) throw new Error(`PATCH agent failed (${res.status}): ${await res.text()}`);
const a = (await res.json()) as { eip712_domain_allowlist?: unknown; eip712_default_policy?: string };
console.log(`eip712_domain_allowlist = ${JSON.stringify(a.eip712_domain_allowlist)}  default = ${a.eip712_default_policy ?? "block"}`);
