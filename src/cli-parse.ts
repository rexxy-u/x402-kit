/** Tiny command router for the x402 CLI (no external dep). */
export class Command {
  private handlers = new Map<string, (args: string[]) => Promise<void> | void>();

  command(name: string, handler: (args: string[]) => Promise<void> | void) {
    this.handlers.set(name, handler);
  }

  async run(argv: string[]) {
    const [name, ...args] = argv;
    const handler = this.handlers.get(name ?? "");
    if (!handler) {
      console.log(
        "x402 — x402 payments on Stellar testnet\n\n" +
          "commands:\n" +
          "  wallet create|import <S...>|balance <S...>\n" +
          "  fund <G...>                 fund via friendbot (testnet)\n" +
          "  pay-url <url> <S...>        pay an x402-gated URL and print the result\n" +
          "  demo-server <G...> [XLM]    run a demo x402-gated server on :4042\n",
      );
      process.exit(name ? 1 : 0);
    }
    try {
      await handler(args);
    } catch (e) {
      console.error("error:", (e as Error).message);
      process.exit(1);
    }
  }
}
