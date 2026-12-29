/**
 * End-to-end test: real Stellar testnet.
 * 1. Fund payer via friendbot.
 * 2. Start demo server gated at 1 XLM, receiver = a funded merchant wallet.
 * 3. Client hits /paid-data -> expects 402 + challenge.
 * 4. fetchWithPayment pays and retries -> expects 200 with real txHash.
 * 5. Independently verify the tx hash on Horizon.
 * 6. Negative: replaying a bogus txHash is rejected with 402.
 */
import { strict as assert } from "node:assert";
import { createDemoServer } from "../src/demo-server.js";
import { fetchWithPayment } from "../src/client.js";
import { createWallet, importWallet, fundFromFriendbot, getBalance, pay, verifyPayment } from "../src/stellar.js";
import { PAYMENT_HEADER } from "../src/types.js";

async function main() {
  const t0 = Date.now();
  console.log("[1] creating wallets...");
  const payer = createWallet();
  const merchant = createWallet();
  const fundPayer = await fundFromFriendbot(payer.publicKey);
  console.log("payer funded, tx:", fundPayer, "balance:", await getBalance(payer.publicKey), "XLM");
  await fundFromFriendbot(merchant.publicKey);

  const PORT = 0;
  const srv = createDemoServer({ port: PORT, receiver: merchant.publicKey, amount: "1" });
  const actualPort = await srv.start();
  const url = `http://localhost:${actualPort}/paid-data`;

  console.log("[2] bare request (expect 402 challenge)...");
  const bare = await fetch(url);
  const challenge = bare.headers.get("x-402-challenge");
  assert(bare.status === 402, "bare request must be 402");
  assert(challenge && JSON.parse(challenge).receiver === merchant.publicKey, "challenge present");
  console.log("402 + challenge OK:", challenge);

  console.log("[3] client pays via fetchWithPayment...");
  const res = await fetchWithPayment<{ data: string; txHash: string; paidBy: string }>(url, {
    payer,
  });
  assert(res.status === 200, `expected 200, got ${res.status}: ${JSON.stringify(res)}`);
  assert(res.txHash, "response must carry the tx hash");
  console.log("200 OK. txHash:", res.txHash);
  console.log("body:", JSON.stringify(res.body));

  console.log("[4] independent Horizon verification...");
  const v = await verifyPayment(res.txHash!, merchant.publicKey, "1");
  assert(v.ok, `horizon verification failed: ${v.reason}`);
  const curlVerify = `curl -s https://horizon-testnet.stellar.org/transactions/${res.txHash} | jq '.successful'`;
  console.log("verify:", v.ok, "|", curlVerify);

  console.log("[5] negative: bogus payment proof must be rejected...");
  const bad = await fetch(url, {
    headers: { [PAYMENT_HEADER]: JSON.stringify({ txHash: "0".repeat(64), sender: payer.publicKey, amount: "1", asset: "XLM" }) },
  });
  assert(bad.status === 402, `bogus proof must get 402, got ${bad.status}`);
  const badBody = (await bad.json()) as { reason?: string };
  console.log("402 rejected:", badBody.reason);

  console.log("[6] balances after payment...");
  const merchantBalance = await getBalance(merchant.publicKey);
  const payerBalance = await getBalance(payer.publicKey);
  console.log("merchant:", merchantBalance, "payer:", payerBalance);
  assert(parseFloat(merchantBalance) >= 10001, "merchant received payment");

  console.log(`\nALL E2E CHECKS PASSED in ${(Date.now() - t0) / 1000}s`);
  process.exit(0);
}

main().catch((e) => {
  console.error("E2E FAILED:", e);
  process.exit(1);
});
