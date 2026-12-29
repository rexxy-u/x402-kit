import {
  CHALLENGE_HEADER,
  PAYMENT_HEADER,
  type X402Challenge,
  type X402PaymentProof,
} from "./types.js";
import { pay } from "./stellar.js";
import type { Wallet } from "./stellar.js";

export interface FetchWithPaymentOptions {
  /** The wallet that pays. Must be funded on testnet. */
  payer: Wallet;
  /** Max challenge rounds (default 1). */
  maxRetries?: number;
}

export interface X402Response<T = unknown> {
  status: number;
  body: T;
  /** Set when a payment was made as part of this request. */
  txHash?: string;
  /** Raw challenge if the server still demanded payment. */
  challenge?: X402Challenge;
}

/**
 * x402 client: fetch a URL; if the server returns 402 with an
 * X-402-Challenge header, pay it on Stellar testnet and retry with
 * an X-402-Payment proof header.
 */
export async function fetchWithPayment<T = unknown>(
  url: string,
  opts: FetchWithPaymentOptions,
  init: RequestInit = {},
): Promise<X402Response<T>> {
  const maxRetries = opts.maxRetries ?? 1;
  let txHash: string | undefined;
  let challenge: X402Challenge | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const headers = new Headers(init.headers ?? {});
    if (attempt > 0 && txHash && challenge) {
      const proof: X402PaymentProof = {
        txHash,
        sender: opts.payer.publicKey,
        amount: challenge.amount,
        asset: challenge.asset,
      };
      headers.set(PAYMENT_HEADER, JSON.stringify(proof));
    }
    const res = await fetch(url, { ...init, headers });
    if (res.status !== 402) {
      const text = await res.text();
      let body: T;
      try {
        body = JSON.parse(text) as T;
      } catch {
        body = text as T;
      }
      return { status: res.status, body, txHash };
    }

    const rawChallenge = res.headers.get(CHALLENGE_HEADER);
    if (!rawChallenge || attempt >= maxRetries) {
      const body = (await res.json().catch(() => null)) as T;
      return {
        status: 402,
        body,
        challenge: rawChallenge ? (JSON.parse(rawChallenge) as X402Challenge) : undefined,
      };
    }
    challenge = JSON.parse(rawChallenge) as X402Challenge;
    if (challenge.network !== "TESTNET") {
      throw new Error(`unsupported network in challenge: ${challenge.network}`);
    }
    txHash = await pay({
      from: opts.payer,
      to: challenge.receiver,
      amount: challenge.amount,
      asset: challenge.asset,
      memo: "x402",
    });
  }
  throw new Error("unreachable");
}
