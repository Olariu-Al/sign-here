# sign-here

**An AI agent signs EIP-712 typed data without ever holding a key.** The agent asks [1Claw](https://1claw.co) to sign a trade order (Base Sepolia, chainId 84532). The signing key lives in 1Claw's HSM. A local verifier then checks the signature offline with viem `verifyTypedData`:
- the real order is **VALID** for the agent's address;
- the same order with one field changed is **INVALID**;
- a request to sign for a contract that isn't allowlisted is **blocked by 1Claw (403)** before anything is signed.

Built for the [1Claw Creator Contest](https://contest.1claw.co).

## How 1Claw is used

| 1Claw feature | What it does here | Where |
|---|---|---|
| **Agent key (`ocv_`)** | The demo runs as an agent, with no human powers | `src/demo.ts` → `createClient` |
| **HSM signing keys** | The verifier takes the agent's public address from 1Claw (`GET /v1/agents/:id/signing-keys`), never from the signer | `src/demo.ts` → `signingKeys.list` |
| **EIP-712 signing (Intents API)** | `POST /v1/agents/:id/sign` with `intent_type: "typed_data"` returns a 65-byte signature; the private key never leaves the HSM | `src/order.ts` → `agents.sign` |
| **EIP-712 domain allowlist (guardrail)** | 1Claw refuses typed data for unknown contracts. Setup allowlists one `verifying_contract`; anything else gets a 403 | `scripts/setup.ts` → `PATCH /v1/agents/:id` |
| **RFC 7807 errors** | A 403 is shown as BLOCKED; a 402 (quota) stops the run and is never retried | `src/order.ts`, `src/demo.ts` |

## Demo

![npm run demo: 1Claw signs an EIP-712 order, viem says VALID, a tampered copy is INVALID, an unlisted contract is blocked](docs/demo.gif)

Recorded from a real run (`vhs docs/demo.tape`).

## How it works

```
 Agent (ocv_ key)                          Verifier (anyone, offline)
   │ Order{maker, sell 10 USDC, buy WETH}      ▲ order + signature
   ▼                                           │
 ┌──────────── 1Claw ─────────────┐            │  viem verifyTypedData(order, sig,
 │ domain on allowlist? ── no ─► 403            │       address from 1Claw signing-keys)
 │        yes ─► HSM signs EIP-712 ├───────────┘  → VALID / INVALID
 └─────────────────────────────────┘
```

## Setup

Node 22+. You need a 1Claw agent with Intents enabled and an EVM signing key (dashboard → Agents).

```bash
npm install
cp .env.example .env        # fill in the agent key and ID, plus a human 1ck_ key for setup
npm run setup               # once: allowlists the demo's verifying contract on the agent
npm run demo                # uses 1 signature
npm test                    # mocked, no network
```

If guardrail edits on your account ask for step-up auth, run setup with `ONECLAW_TOTP=<6-digit code>`.

## Files

- `src/order.ts`: the Order type, input validation, the EIP-712 JSON sent to 1Claw, the viem verifier
- `src/demo.ts`: the four-step demo
- `scripts/setup.ts`: sets `eip712_domain_allowlist` on the agent
- `test/order.test.ts`: tests against a mocked 1Claw that signs with a throwaway key

## License

MIT
