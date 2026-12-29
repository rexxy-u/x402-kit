import { Response, NextFunction, Request } from "express";
import {
  CHALLENGE_HEADER,
  PAYMENT_HEADER,
  type X402Challenge,
  type X402PaymentProof,
} from "./types.js";
import { verifyPayment } from "./stellar.js";

export interface X402ServerOptions {
  /** Price per request in XLM, e.g. "1". */
  amount: string;
  /** Receiving Stellar address (G...). */
  receiver: string;
  network?: "TESTNET";
}

/**
 * Express middleware implementing the x402 flow.
 * Requests without a payment proof get a 402 + X-402-Challenge header.
 * Requests with a proof get the payment verified against Horizon testnet;
 * invalid payments get 402 again with an error body.
 */
export function x402Middleware(opts: X402ServerOptions) {
  const challenge: X402Challenge = {
    amount: opts.amount,
    asset: "XLM",
    receiver: opts.receiver,
    network: opts.network ?? "TESTNET",
  };
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const raw = req.get(PAYMENT_HEADER);
    if (!raw) {
      res.setHeader(CHALLENGE_HEADER, JSON.stringify(challenge));
      res.status(402).json({
        error: "Payment required",
        challenge,
        how: `Send a Stellar payment of ${opts.amount} XLM to ${opts.receiver} on testnet, then retry with an ${PAYMENT_HEADER} header: {"txHash":"...","sender":"...","amount":"${opts.amount}","asset":"XLM"}`,
      });
      return;
    }
    let proof: X402PaymentProof;
    try {
      proof = JSON.parse(raw);
    } catch {
      res.status(402).json({ error: "invalid X-402-Payment header: not JSON" });
      return;
    }
    if (!proof.txHash) {
      res.status(402).json({ error: "invalid X-402-Payment header: missing txHash" });
      return;
    }
    const result = await verifyPayment(proof.txHash, opts.receiver, opts.amount);
    if (!result.ok) {
      res.status(402).json({ error: "payment verification failed", reason: result.reason });
      return;
    }
    // Attach verified payment info for the route handler.
    (req as Request & { x402?: X402PaymentProof }).x402 = proof;
    next();
  };
}
