import express, { Request, Response } from "express";
import { x402Middleware } from "./middleware.js";

export interface DemoServerOptions {
  port: number;
  receiver: string;
  amount: string;
}

export function createDemoServer({ port, receiver, amount }: DemoServerOptions) {
  const app = express();
  app.use(express.json());
  app.get("/", (_req: Request, res: Response) => {
    res.json({
      name: "x402-kit demo server",
      endpoints: {
        "/paid-data": "requires an x402 payment on Stellar testnet",
      },
    });
  });
  app.get("/paid-data", x402Middleware({ amount, receiver }), (req: Request, res: Response) => {
    res.json({
      data: "This is paid content, unlocked by an x402 payment on Stellar testnet.",
      paidBy: (req as Request & { x402?: { sender: string } }).x402?.sender ?? null,
      txHash: (req as Request & { x402?: { txHash: string } }).x402?.txHash ?? null,
    });
  });
  let boundPort: number | undefined;
  const start = () =>
    new Promise<number>((resolve) => {
      const server = app.listen(port, () => {
        boundPort = (server.address() as { port: number }).port;
        resolve(boundPort);
      });
    });
  return { app, start, get port() { return boundPort ?? port; } };
}
