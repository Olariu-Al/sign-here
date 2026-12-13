import { getAddress, isAddress, isHex, recoverTypedDataAddress, verifyTypedData, type Address, type Hex } from "viem";

export const CHAIN = "base-sepolia";
export const CHAIN_ID = 84532;

export type Order = { maker: Address; sellToken: Address; buyToken: Address; sellAmount: bigint; buyAmount: bigint; expiry: bigint; nonce: bigint };

export const VERIFYING_CONTRACT: Address = "0x000000000000000000000000000000000000c1a0";
const domain = { name: "SignHere Orders", version: "1", chainId: CHAIN_ID, verifyingContract: VERIFYING_CONTRACT };
const types = {
  Order: [
    { name: "maker", type: "address" },
    { name: "sellToken", type: "address" },
    { name: "buyToken", type: "address" },
    { name: "sellAmount", type: "uint256" },
    { name: "buyAmount", type: "uint256" },
    { name: "expiry", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

const uint = (name: string, v: unknown): bigint => {
  if (typeof v !== "string" || !/^[0-9]{1,78}$/.test(v)) throw new Error(`${name} must be a non-negative integer string`);
  const n = BigInt(v);
  if (n >= 2n ** 256n) throw new Error(`${name} does not fit in uint256`);
  return n;
};
const addr = (name: string, v: unknown): Address => {
  if (typeof v !== "string" || !isAddress(v, { strict: false })) throw new Error(`${name} must be a 0x address`);
  return getAddress(v);
};

/** Validate untrusted input (CLI args, LLM output) before anything is sent to 1Claw for signing. */
export function parseOrder(input: Record<string, unknown>, now = BigInt(Math.floor(Date.now() / 1000))): Order {
  const o: Order = {
    maker: addr("maker", input.maker),
    sellToken: addr("sellToken", input.sellToken),
    buyToken: addr("buyToken", input.buyToken),
    sellAmount: uint("sellAmount", input.sellAmount),
    buyAmount: uint("buyAmount", input.buyAmount),
    expiry: uint("expiry", input.expiry),
    nonce: uint("nonce", input.nonce),
  };
  if (o.sellAmount === 0n || o.buyAmount === 0n) throw new Error("amounts must be > 0");
  if (o.sellToken === o.buyToken) throw new Error("sellToken and buyToken must differ");
  if (o.expiry <= now) throw new Error("expiry must be in the future");
  return o;
}

export const typedData = (message: Order) => ({ domain, types, primaryType: "Order" as const, message });

/** eth_signTypedData_v4 JSON for the 1Claw API: EIP712Domain listed, uint256 as decimal strings. */
export const toApiJson = (message: Order) =>
  JSON.parse(JSON.stringify({
    ...typedData(message),
    types: { EIP712Domain: [{ name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" }], ...types },
  }, (_, v) => (typeof v === "bigint" ? v.toString() : v)));

/** Offline check: was this exact order signed by `signer`? Also returns who actually signed it. */
export async function verifyOrder(message: Order, signature: string, signer: Address) {
  if (!isHex(signature) || signature.length !== 132) throw new Error("signature must be 65 bytes of hex");
  const td = typedData(message);
  const valid = await verifyTypedData({ ...td, address: signer, signature: signature as Hex });
  const recovered = await recoverTypedDataAddress({ ...td, signature: signature as Hex });
  return { valid, recovered };
}

type Signer = { agents: { sign(agentId: string, body: { intent_type: "typed_data"; chain: string; typed_data: unknown }): Promise<{ data: { signature?: string; from: string } | null; error: { detail?: string; message?: string } | null; meta?: { status: number } }> } };

/** Ask 1Claw to sign the order with the agent's HSM key. Throws with the HTTP status; a 402 must not be retried. */
export async function requestSignature(agent: Signer, agentId: string, order: Order) {
  const res = await agent.agents.sign(agentId, { intent_type: "typed_data", chain: CHAIN, typed_data: toApiJson(order) });
  if (!res.data?.signature) throw Object.assign(new Error(`1Claw sign failed (${res.meta?.status ?? 0}): ${res.error?.detail || res.error?.message || "no signature"}`), { status: res.meta?.status ?? 0 });
  return { signature: res.data.signature, from: res.data.from };
}
