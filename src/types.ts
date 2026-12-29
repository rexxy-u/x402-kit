/**
 * x402-kit: x402 (HTTP 402) payments on Stellar.
 *
 * Protocol flow (testnet):
 *  1. Client GETs a URL. Server responds 402 with `X-402-Challenge` header:
 *     JSON { amount, asset, receiver, network, memo? }
 *  2. Client builds + submits a Stellar PaymentOperation to `receiver`
 *     for `amount` of `asset` (XLM native by default) on testnet.
 *  3. Client retries the request with `X-402-Payment` header:
 *     JSON { txHash, sender, amount, asset }
 *  4. Server verifies the tx on Horizon (success, ops, destination, amount,
 *     asset, not-too-old) and serves the paid content.
 */

export const CHALLENGE_HEADER = "x-402-challenge";
export const PAYMENT_HEADER = "x-402-payment";

export type Network = "TESTNET";

export interface X402Challenge {
  /** Amount to pay, in units of the asset (e.g. XLM). */
  amount: string;
  /** Asset code, "XLM" for native. */
  asset: string;
  /** Stellar address (G...) that receives the payment. */
  receiver: string;
  network: Network;
  /** Ledger sequence requirement expires after this many seconds. */
  ttlSeconds?: number;
}

export interface X402PaymentProof {
  txHash: string;
  sender: string;
  amount: string;
  asset: string;
}

export const HORIZON_TESTNET = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_TESTNET = "https://friendbot.stellar.org";
