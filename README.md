# x402-kit

**TypeScript SDK + CLI for [x402](https://www.x402.org) payments on Stellar testnet.**

x402 is an HTTP-native payment protocol: a server responds `402 Payment Required` with payment details, the client pays on-chain, and retries the request with payment proof. This kit implements that flow on **Stellar (testnet only)**, where the proof is a real, Horizon-verifiable transaction hash.

Built for the Stellar Hacks: Full Orbit hackathon.

## Quickstart (SDK)

```bash
npm install x402-kit   # or clone + npm install
```

```ts
import { createWallet, fundFromFriendbot, fetchWithPayment } from "x402-kit";

const payer = createWallet();
await fundFromFriendbot(payer.publicKey); // testnet XLM from friendbot

const res = await fetchWithPayment("http://localhost:4042/paid-data", { payer });
console.log(res.status, res.body, res.txHash); // 200, paid content, real tx hash
```

## Quickstart (CLI)

```bash
npx tsx src/cli.ts wallet create            # prints public + secret key
npx tsx src/cli.ts fund <G...>              # friendbot top-up (testnet)
npx tsx src/cli.ts demo-server <G...> 1     # gated server on :4042
npx tsx src/cli.ts pay-url http://localhost:4042/paid-data <S...>
```

## Architecture

```
client (fetchWithPayment)                 server (x402Middleware)
        │  GET /paid-data                        │
        │ ─────────────────────────────────────► │
        │ ◄── 402 + X-402-Challenge ──────────── │ { amount, asset:"XLM", receiver, network }
        │                                        │
   build & submit PaymentOperation              │
   to Horizon testnet (stellar-sdk)             │
        │                                        │
        │  GET /paid-data                        │
        │  X-402-Payment: {txHash,...}           │
        │ ─────────────────────────────────────► │
        │                                        │  verifyPayment(): GET tx on Horizon,
        │ ◄──────────── 200 JSON ─────────────── │  check success + payment op
        │                                        │  (destination, amount, asset)
```

- **Client** (`src/client.ts`): `fetchWithPayment()` — fetch → 402 challenge → pay on Stellar → retry with `X-402-Payment` proof header.
- **Server middleware** (`src/middleware.ts`): `x402Middleware({ amount, receiver })` for Express — declares the challenge, verifies payments against Horizon before serving.
- **Stellar layer** (`src/stellar.ts`): wallet create/import, friendbot funding, payment build+sign+submit, and `verifyPayment()` (tx exists, succeeded, contains a native payment of the exact amount to the receiver).
- **CLI** (`src/cli.ts`): wallet, fund, pay-url, demo-server.

## End-to-end proof

`npm test` runs a full e2e: friendbot-funds a payer, starts the gated demo server, gets a 402, pays on testnet, gets 200, independently verifies the tx on Horizon, and asserts bogus proofs are rejected with 402.

Latest passing run (2026-12-30):

```
[2] bare request (expect 402 challenge)... 402 + challenge OK
[3] client pays via fetchWithPayment...   200 OK. txHash: d69f6ae9e1fbc3dfa6c3d837011e3564975fafc06eb93364524926a55a344403
[4] independent Horizon verification...   verify: true
[5] negative: bogus payment proof...      402 rejected
[6] balances: merchant 10001.0000000, payer 9998.9999900
ALL E2E CHECKS PASSED in 32.26s
```

Every on-chain claim above is verifiable on Horizon:

```bash
curl -s https://horizon-testnet.stellar.org/transactions/d69f6ae9e1fbc3dfa6c3d837011e3564975fafc06eb93364524926a55a344403 | jq '{successful, memo, ledger}'
```

Example friendbot funding tx: `8c9c71a0e1e6a268d4b6fd15618a19767a6e594abe647b16b382747da8c95720`
Example CLI `pay-url` tx: `158e06ded0e21efb311feeeac398f0f3f1b13461f6ef56d452c7ace7aa1c4ae7`

Related proven network contracts on Stellar testnet (indexed by our sibling project [stellar-agent-payments-dashboard](https://github.com/rexxy-u/stellar-agent-payments-dashboard)):
- x402 contract: `CCS2VY3NOWFYXOLUEIC67XQNJVIY6JN4MR22XABIZUXZXLFWIIGMUZI4`
- DEMOX402 SAC: `CBSLNOD3OCRM43K2XJB2T475OPIURJ3EXYLOPXLKQX2BF7YEHU4OL3JT`

## Honest status

**Real (verified on Stellar testnet):**
- Full x402 flow: 402 challenge → on-chain payment → proof retry → Horizon verification.
- Real XLM payments, real tx hashes, real friendbot funding — all Horizon-checkable via the curls above.
- Negative paths (bogus/fake tx hashes) are rejected server-side.

**Scaffolding / not implemented:**
- **Testnet only.** There is deliberately no mainnet support; mainnet funds are never touched.
- **XLM only.** Non-native (issued) assets are refused with a clear error, both client and server side.
- **No replay protection / nonce tracking yet.** The same verified txHash could be presented to multiple requests; production use should track consumed hashes (or embed a per-request memo) before reuse. Verification itself is real, dedupe is not.
- **No Soroban escrow contract in this repo.** Real deployed Soroban x402 contracts exist on testnet (see above) and are indexed by our companion dashboard, but x402-kit's on-chain step is a plain payment op, not an escrow invocation.
- **Express-only middleware.** A framework-agnostic adapter is straightforward but not shipped.
- `npm publish` has not been run; install via clone.

## Security notes

- Secrets (`S...`) are printed by `wallet create` and accepted by `pay-url` / `wallet import` — handle them like cash. Nothing is persisted to disk by the CLI.
- The kit is testnet-scoped by design; `fetchWithPayment` refuses challenges claiming a non-testnet network.
