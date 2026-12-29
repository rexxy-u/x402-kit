#!/usr/bin/env node
import { Command } from "./cli-parse.js";
import { createWallet, importWallet, fundFromFriendbot, getBalance, pay } from "./stellar.js";
import { fetchWithPayment } from "./client.js";
import { createDemoServer } from "./demo-server.js";

const cmd = new Command();

cmd.command("wallet", async (args: string[]) => {
  const sub = args[0] ?? "create";
  if (sub === "create") {
    const w = createWallet();
    console.log("public: ", w.publicKey);
    console.log("secret: ", w.secretKey);
    console.log("Fund it: x402 fund " + w.publicKey);
  } else if (sub === "import") {
    const secret = args[1];
    if (!secret) throw new Error("usage: x402 wallet import <S...>");
    const w = importWallet(secret);
    console.log("public: ", w.publicKey);
  } else if (sub === "balance") {
    const w = importWallet(args[1]);
    console.log(await getBalance(w.publicKey), "XLM");
  } else {
    throw new Error("usage: x402 wallet [create|import <S...>|balance <S...>]");
  }
});

cmd.command("fund", async (args: string[]) => {
  const addr = args[0];
  if (!addr) throw new Error("usage: x402 fund <G...>");
  const hash = await fundFromFriendbot(addr);
  console.log("funded. tx:", hash);
});

cmd.command("pay-url", async (args: string[]) => {
  const [url, secret] = args;
  if (!url || !secret) throw new Error("usage: x402 pay-url <url> <S... payer secret>");
  const w = importWallet(secret);
  const res = await fetchWithPayment(url, { payer: w });
  console.log(JSON.stringify(res, null, 2));
});

cmd.command("demo-server", async (args: string[]) => {
  const receiver = args[0];
  const amount = args[1] ?? "1";
  if (!receiver) throw new Error("usage: x402 demo-server <receiver G...> [amount XLM]");
  const srv = createDemoServer({ port: 4042, receiver, amount });
  await srv.start();
  console.log(`x402 demo server listening on http://localhost:4042`);
  console.log(`GET http://localhost:4042/paid-data -> 402 challenge, ${amount} XLM to ${receiver}`);
});

cmd.run(process.argv.slice(2));
