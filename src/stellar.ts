import {
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  Horizon,
  Asset,
  Memo,
} from "@stellar/stellar-sdk";
import { FRIENDBOT_TESTNET, HORIZON_TESTNET, type Network } from "./types.js";

const server = (network: Network = "TESTNET") =>
  new Horizon.Server(HORIZON_TESTNET);

export interface Wallet {
  publicKey: string;
  secretKey: string;
}

export function createWallet(): Wallet {
  const kp = Keypair.random();
  return { publicKey: kp.publicKey(), secretKey: kp.secret() };
}

export function importWallet(secretKey: string): Wallet {
  const kp = Keypair.fromSecret(secretKey.trim());
  return { publicKey: kp.publicKey(), secretKey: kp.secret() };
}

/** Fund an address with XLM via the Stellar testnet friendbot. Returns the tx hash. */
export async function fundFromFriendbot(publicKey: string): Promise<string> {
  const res = await fetch(`${FRIENDBOT_TESTNET}?addr=${encodeURIComponent(publicKey)}`);
  const body = (await res.json()) as { hash?: string; detail?: string };
  if (!res.ok) throw new Error(`friendbot failed: ${JSON.stringify(body)}`);
  return body.hash as string;
}

export async function getBalance(publicKey: string): Promise<string> {
  const acct = await server().loadAccount(publicKey);
  const native = acct.balances.find((b) => b.asset_type === "native");
  return native ? native.balance : "0";
}

export interface PayOptions {
  from: Wallet;
  to: string;
  amount: string;
  /** "XLM" for native; only XLM is supported in v0.1 */
  asset?: string;
  memo?: string;
  network?: Network;
}

/** Build, sign and submit a payment on Stellar testnet. Returns the tx hash. */
export async function pay(opts: PayOptions): Promise<string> {
  if (opts.asset && opts.asset !== "XLM") {
    throw new Error(`asset ${opts.asset} not supported yet; use XLM (native)`);
  }
  const srv = server();
  const source = await srv.loadAccount(opts.from.publicKey);
  const tx = new TransactionBuilder(source, {
    fee: "10000",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: opts.to,
        asset: Asset.native(),
        amount: opts.amount,
      }),
    )
    .addMemo(opts.memo ? Memo.text(opts.memo) : Memo.none())
    .setTimeout(120)
    .build();
  tx.sign(Keypair.fromSecret(opts.from.secretKey));
  const res = await srv.submitTransaction(tx);
  return res.hash;
}

export interface VerifyResult {
  ok: boolean;
  txHash: string;
  reason?: string;
}

/**
 * Verify that a testnet tx hash exists, succeeded, and contains a payment
 * to `receiver` for exactly `amount` XLM.
 */
export async function verifyPayment(
  txHash: string,
  receiver: string,
  amount: string,
  asset = "XLM",
): Promise<VerifyResult> {
  if (asset !== "XLM") {
    return { ok: false, txHash, reason: `asset ${asset} not supported; use XLM` };
  }
  let tx: { successful: boolean; _links?: { operations?: { href: string } } } | null = null;
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${HORIZON_TESTNET}/transactions/${txHash}`);
    if (res.ok) {
      tx = (await res.json()) as { successful: boolean; _links?: { operations?: { href: string } } };
      break;
    }
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
  if (!tx) return { ok: false, txHash, reason: "tx not found on Horizon" };
  if (!tx.successful) return { ok: false, txHash, reason: "tx not successful" };

  // Small retry: Horizon can briefly 404 ops right after a tx is submitted.
  // NOTE: use the non-templated URL — tx._links.operations.href is an
  // RFC 6570 template ("...operations{?cursor,limit,order}") and 404s if
  // fetched verbatim.
  let ops: Array<{ type: string; to: string; amount: string; asset_type: string }> = [];
  for (let i = 0; i < 5; i++) {
    const opsRes = await fetch(`${HORIZON_TESTNET}/transactions/${txHash}/operations`);
    const body = (await opsRes.json().catch(() => null)) as
      | { _embedded?: { records?: Array<{ type: string; to: string; amount: string; asset_type: string }> } }
      | null;
    ops = body?._embedded?.records ?? [];
    if (ops.length > 0) break;
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
  const expected = parseFloat(amount);
  const payment = ops.find(
    (o) =>
      o.type === "payment" &&
      o.to === receiver &&
      o.asset_type === "native" &&
      Math.abs(parseFloat(o.amount) - expected) < 1e-9,
  );
  if (!payment) {
    return {
      ok: false,
      txHash,
      reason: `no native payment of ${amount} XLM to ${receiver} in tx ${txHash}`,
    };
  }
  return { ok: true, txHash };
}
