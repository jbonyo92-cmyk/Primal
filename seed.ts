import type { Chain, Mint, Order, Wallet } from "./types";

const U6 = 1_000_000n;
const SOL = 1_000_000_000n;

function tokens(human: bigint): string {
  return (human * U6).toString();
}

function sols(human: bigint): string {
  return (human * SOL).toString();
}

const RECEIVERS: Mint["allowlist"] = ["you", "maker", "creator", "delegate", "treasury", "vault", "pool"];

function mint(partial: Pick<Mint, "id" | "symbol" | "name" | "hook" | "delegate"> & Partial<Mint>): Mint {
  return {
    royaltyBps: 0,
    antibotHighBps: 1_200,
    antibotLowBps: 50,
    antibotWindow: 8,
    tradeCount: 0,
    transferFeeBps: 0,
    allowlist: [...RECEIVERS],
    breach: [],
    hookRevoked: false,
    dbcVolume: "0",
    refPrice: "40000",
    ...partial,
  };
}

function ladder(mintId: string, ref: bigint, size: bigint): Order[] {
  return [
    { id: `${mintId}-a1`, mintId, side: "ask", amount: tokens(size), price: ref.toString() },
    { id: `${mintId}-a2`, mintId, side: "ask", amount: tokens(size / 2n), price: ((ref * 103n) / 100n).toString() },
    { id: `${mintId}-a3`, mintId, side: "ask", amount: tokens(size / 4n), price: ((ref * 108n) / 100n).toString() },
    { id: `${mintId}-b1`, mintId, side: "bid", amount: tokens(size), price: ((ref * 97n) / 100n).toString() },
    { id: `${mintId}-b2`, mintId, side: "bid", amount: tokens(size / 2n), price: ((ref * 92n) / 100n).toString() },
  ];
}

function balances(you: bigint, maker: bigint, vault: bigint): Record<Wallet, string> {
  return {
    you: tokens(you),
    maker: tokens(maker),
    creator: tokens(20_000n),
    delegate: "0",
    treasury: "0",
    vault: tokens(vault),
  };
}

export function initialChain(): Chain {
  const mints: Mint[] = [
    mint({
      id: "royal",
      symbol: "ROYAL",
      name: "Royalty hook",
      hook: "royalty",
      delegate: "none",
      royaltyBps: 250,
      refPrice: "40000",
    }),
    mint({
      id: "gate",
      symbol: "GATE",
      name: "Allowlist + program delegate",
      hook: "allowlist",
      delegate: "program",
      refPrice: "31250",
    }),
    mint({
      id: "key",
      symbol: "KEY",
      name: "EOA permanent delegate",
      hook: "royalty",
      delegate: "eoa",
      royaltyBps: 100,
      refPrice: "50000",
    }),
    mint({
      id: "fee",
      symbol: "FEE",
      name: "Transfer fee only",
      hook: "none",
      delegate: "none",
      transferFeeBps: 100,
      refPrice: "40000",
    }),
  ];

  return {
    sol: {
      you: sols(20n),
      maker: sols(80n),
      creator: sols(5n),
      delegate: sols(6n),
      treasury: sols(4n),
      vault: "0",
    },
    tokens: {
      royal: balances(25_000n, 400_000n, 40_000n),
      gate: balances(25_000n, 400_000n, 40_000n),
      key: balances(40_000n, 500_000n, 250_000n),
      fee: balances(25_000n, 400_000n, 0n),
    },
    mints,
    pools: {
      royal: { token: tokens(1_000_000n), sol: sols(40n) },
      gate: { token: tokens(800_000n), sol: sols(25n) },
      fee: { token: tokens(500_000n), sol: sols(20n) },
    },
    orders: [
      ...ladder("royal", 40_000n, 60_000n),
      ...ladder("gate", 31_250n, 60_000n),
      ...ladder("key", 50_000n, 80_000n),
      ...ladder("fee", 40_000n, 60_000n),
    ],
  };
}
