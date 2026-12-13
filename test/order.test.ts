import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { parseOrder, requestSignature, toApiJson, typedData, verifyOrder } from "../src/order.js";

const hsm = privateKeyToAccount(generatePrivateKey()); // stands in for the 1Claw HSM key
const input = {
  maker: hsm.address,
  sellToken: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  buyToken: "0x4200000000000000000000000000000000000006",
  sellAmount: "10000000", buyAmount: "3000000000000000", expiry: "4000000000", nonce: "1",
};
const order = parseOrder(input, 1n);

// Mocked 1Claw: signs what the API receives, so the test proves the JSON we send hashes like viem's typed data.
const fakeAgent = (status = 200) => ({
  agents: {
    sign: async (_id: string, body: any) => {
      if (status !== 200) return { data: null, error: { detail: "quota exceeded" }, meta: { status } };
      assert.equal(body.intent_type, "typed_data");
      assert.equal(body.chain, "base-sepolia");
      assert.equal(typeof body.typed_data.message.sellAmount, "string");
      const { EIP712Domain, ...types } = body.typed_data.types;
      const m = body.typed_data.message;
      const message = { ...m, sellAmount: BigInt(m.sellAmount), buyAmount: BigInt(m.buyAmount), expiry: BigInt(m.expiry), nonce: BigInt(m.nonce) };
      return { data: { signature: await hsm.signTypedData({ ...body.typed_data, types, message }), from: hsm.address }, error: null, meta: { status: 200 } };
    },
  },
});

test("signed order verifies VALID for the agent's address", async () => {
  const { signature } = await requestSignature(fakeAgent(), "agent-id", order);
  const r = await verifyOrder(order, signature, hsm.address);
  assert.equal(r.valid, true);
  assert.equal(r.recovered, hsm.address);
});

test("one changed field -> INVALID, recovers a different address", async () => {
  const { signature } = await requestSignature(fakeAgent(), "agent-id", order);
  const r = await verifyOrder({ ...order, sellAmount: 1_000_000_000n }, signature, hsm.address);
  assert.equal(r.valid, false);
  assert.notEqual(r.recovered, hsm.address);
});

test("402 from 1Claw surfaces the status so the caller stops", async () => {
  await assert.rejects(requestSignature(fakeAgent(402), "agent-id", order), (e: any) => e.status === 402 && /quota/.test(e.message));
});

test("API JSON lists EIP712Domain and uses decimal strings", () => {
  const j = toApiJson(order);
  assert.deepEqual(j.types.EIP712Domain.map((f: any) => f.name), ["name", "version", "chainId", "verifyingContract"]);
  assert.equal(j.message.buyAmount, "3000000000000000");
  assert.equal(typedData(order).domain.chainId, 84532);
});

test("parseOrder rejects bad input", () => {
  assert.throws(() => parseOrder({ ...input, maker: "0x123" }, 1n), /maker/);
  assert.throws(() => parseOrder({ ...input, sellAmount: "-5" }, 1n), /sellAmount/);
  assert.throws(() => parseOrder({ ...input, sellAmount: "0" }, 1n), /> 0/);
  assert.throws(() => parseOrder({ ...input, buyAmount: (2n ** 256n).toString() }, 1n), /uint256/);
  assert.throws(() => parseOrder({ ...input, buyToken: input.sellToken }, 1n), /differ/);
  assert.throws(() => parseOrder(input, 5_000_000_000n), /future/);
});

test("verifyOrder rejects a malformed signature", async () => {
  await assert.rejects(verifyOrder(order, "0xdead", hsm.address), /65 bytes/);
});
