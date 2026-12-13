// Agent-run, ocv_ key only: the agent asks 1Claw to sign an EIP-712 order; the key stays in the HSM.
import { createClient } from "@1claw/sdk";
import { getAddress } from "viem";
import { parseOrder, requestSignature, toApiJson, verifyOrder, CHAIN, CHAIN_ID } from "./order.js";

const { ONECLAW_AGENT_API_KEY, ONECLAW_AGENT_ID } = process.env;
if (!ONECLAW_AGENT_API_KEY?.startsWith("ocv_") || !ONECLAW_AGENT_ID) throw new Error("Set ONECLAW_AGENT_API_KEY (ocv_...) and ONECLAW_AGENT_ID in .env");
const agent = createClient({ baseUrl: "https://api.1claw.co", apiKey: ONECLAW_AGENT_API_KEY, agentId: ONECLAW_AGENT_ID });

// The verifier trusts 1Claw's signing-key record for the address, not the signer's own claim.
const keys = await agent.signingKeys.list(ONECLAW_AGENT_ID);
const key = keys.data?.keys.find((k) => k.chain === "ethereum" && k.is_active && k.address);
if (!key?.address) throw new Error(`No active EVM signing key for this agent (${keys.meta?.status}): ${keys.error?.detail ?? ""}`);
const signer = getAddress(key.address);
console.log(`Agent's HSM signing key  ${signer}  (public address only, from 1Claw)`);

const order = parseOrder({
  maker: signer,
  sellToken: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", // USDC on Base Sepolia
  buyToken: "0x4200000000000000000000000000000000000006", // WETH on Base Sepolia
  sellAmount: "10000000", // 10 USDC
  buyAmount: "3000000000000000", // 0.003 WETH
  expiry: String(Math.floor(Date.now() / 1000) + 3600),
  nonce: "1",
});
console.log(`\n1. Agent asks 1Claw to sign an EIP-712 Order (${CHAIN}, chainId ${CHAIN_ID}): sell 10 USDC for 0.003 WETH`);
let sig: { signature: string; from: string };
try {
  sig = await requestSignature(agent, ONECLAW_AGENT_ID, order);
} catch (e: any) {
  console.log(`   ${e.message}`);
  process.exit(e.status === 402 ? 2 : 1); // 402 = quota: stop, never retry
}
console.log(`   signature ${sig.signature.slice(0, 18)}…${sig.signature.slice(-8)}  (65 bytes, signed inside the HSM)`);

console.log(`\n2. Local verifier (viem verifyTypedData), no network:`);
const ok = await verifyOrder(order, sig.signature, signer);
console.log(`   ${ok.valid ? "VALID" : "INVALID"}  recovered ${ok.recovered}`);

console.log(`\n3. Someone edits the signed order: sellAmount 10 USDC -> 1000 USDC`);
const bad = await verifyOrder({ ...order, sellAmount: 1_000_000_000n }, sig.signature, signer);
console.log(`   ${bad.valid ? "VALID" : "INVALID"}  recovered ${bad.recovered} (not the agent)`);

console.log(`\n4. Agent asks to sign the same order for a contract NOT on its EIP-712 allowlist`);
const td = toApiJson(order);
const blocked = await agent.agents.sign(ONECLAW_AGENT_ID, { intent_type: "typed_data", chain: CHAIN, typed_data: { ...td, domain: { ...td.domain, verifyingContract: "0x000000000000000000000000000000000000dEaD" } } });
console.log(blocked.data?.signature ? "   SIGNED (guardrail missing!)" : `   BLOCKED by 1Claw (${blocked.meta?.status}): nothing signed`);
process.exit(ok.valid && !bad.valid && !blocked.data?.signature ? 0 : 1);
