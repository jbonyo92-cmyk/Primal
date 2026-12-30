export const TOKEN_DECIMALS = 6;
export const SOL_DECIMALS = 9;
export const PROTOCOL_FEE_BPS = 30;
export const DBC_THRESHOLD = 2_000_000_000n;

export type Wallet = "you" | "maker" | "creator" | "delegate" | "treasury" | "vault";
export type Receiver = Wallet | "pool";
export type DelegateKind = "program" | "eoa" | "none";
export type HookKind = "none" | "royalty" | "allowlist" | "antibot";

export type VenueId =
  | "primal-amm"
  | "primal-book"
  | "raydium-v4"
  | "raydium-cpmm"
  | "orca"
  | "meteora-dlmm"
  | "meteora-dbc"
  | "jupiter";

export type Side = "buy" | "sell";
export type Tab = "trade" | "venues" | "forge";
export type EnforceReason = "breach" | "discretion";
export type EnforceTarget = "you" | "pool" | "vault";

export interface Mint {
  id: string;
  symbol: string;
  name: string;
  hook: HookKind;
  royaltyBps: number;
  antibotHighBps: number;
  antibotLowBps: number;
  antibotWindow: number;
  tradeCount: number;
  transferFeeBps: number;
  /** Who can sign as permanent delegate. `program` is the immutable Primal PDA. */
  delegate: DelegateKind;
  allowlist: Receiver[];
  /** Wallets with a policy breach the program is allowed to enforce. */
  breach: Wallet[];
  hookRevoked: boolean;
  dbcVolume: string;
  refPrice: string;
}

export interface Pool {
  token: string;
  sol: string;
}

export interface Order {
  id: string;
  mintId: string;
  side: "ask" | "bid";
  amount: string;
  price: string;
}

export interface Chain {
  sol: Record<Wallet, string>;
  tokens: Record<string, Record<Wallet, string>>;
  mints: Mint[];
  pools: Record<string, Pool>;
  orders: Order[];
}

export interface TraceStep {
  title: string;
  detail: string;
  status: "ok" | "fail" | "info";
}

export interface AccountMeta {
  name: string;
  present: boolean;
  note: string;
}

export interface Result {
  ok: boolean;
  code: string;
  summary: string;
  steps: TraceStep[];
  accounts: AccountMeta[];
  youSolDelta: string;
  youTokenDelta: string;
}

export interface VenueInfo {
  id: VenueId;
  name: string;
  group: "primal" | "existing";
  line: string;
  hook: string;
  delegate: string;
  fee: string;
}

export const WALLETS: Wallet[] = ["you", "maker", "creator", "delegate", "treasury", "vault"];

export const WALLET_LABEL: Record<Wallet, string> = {
  you: "You",
  maker: "Maker",
  creator: "Creator",
  delegate: "EOA delegate",
  treasury: "Program coffer",
  vault: "Foreign vault",
};
