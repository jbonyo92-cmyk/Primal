import { cmp } from "./format";
import {
  DBC_THRESHOLD,
  PROTOCOL_FEE_BPS,
  type AccountMeta,
  type Chain,
  type DelegateKind,
  type EnforceReason,
  type EnforceTarget,
  type HookKind,
  type Mint,
  type Order,
  type Result,
  type Side,
  type TraceStep,
  type VenueId,
  type Wallet,
} from "./types";

const U6 = 1_000_000n;
const FEE = BigInt(PROTOCOL_FEE_BPS);

export interface TradeRequest {
  mintId: string;
  venue: VenueId;
  side: Side;
  /** Buy: lamports in. Sell: token base units in. */
  amount: string;
}

export interface ForgeSpec {
  symbol: string;
  name: string;
  hook: HookKind;
  royaltyBps: number;
  transferFeeBps: number;
  delegate: DelegateKind;
  antibotHighBps: number;
}

const CUSTODIAL = new Set<VenueId>([
  "primal-amm",
  "raydium-v4",
  "raydium-cpmm",
  "orca",
  "meteora-dlmm",
  "meteora-dbc",
  "jupiter",
]);

function bi(value: string): bigint {
  return BigInt(value);
}

function clone(chain: Chain): Chain {
  return structuredClone(chain);
}

function mintOf(chain: Chain, id: string): Mint | undefined {
  return chain.mints.find((mint) => mint.id === id);
}

export function hookLive(mint: Mint): boolean {
  return mint.hook !== "none" && !mint.hookRevoked;
}

export function spot(chain: Chain, mintId: string): string {
  const pool = chain.pools[mintId];
  const mint = mintOf(chain, mintId);
  if (!mint) return "0";
  if (pool && bi(pool.token) > 0n) return ((bi(pool.sol) * U6) / bi(pool.token)).toString();
  return mint.refPrice;
}

function sideBps(mint: Mint): bigint {
  if (!hookLive(mint)) return 0n;
  if (mint.hook === "royalty") return BigInt(mint.royaltyBps);
  if (mint.hook === "antibot") return BigInt(mint.tradeCount < mint.antibotWindow ? mint.antibotHighBps : mint.antibotLowBps);
  return 0n;
}

function hookLamports(mint: Mint, notional: bigint): bigint {
  return (notional * sideBps(mint)) / 10_000n;
}

function hookExtra(mint: Mint): string {
  if (mint.hook === "allowlist") return "Allowlist PDA";
  if (mint.hook === "antibot") return "Coffer SOL (antibot)";
  if (mint.hook === "royalty") return "Creator SOL (royalty)";
  return "Hook extra account";
}

function passesHook(venue: VenueId): boolean {
  return venue === "primal-amm" || venue === "primal-book" || venue === "meteora-dbc";
}

function venueName(venue: VenueId): string {
  if (venue === "primal-amm") return "Primal Hook AMM";
  if (venue === "primal-book") return "Primal Claw Book";
  if (venue === "meteora-dbc") return "Meteora DBC";
  if (venue === "raydium-cpmm") return "Raydium CPMM";
  if (venue === "meteora-dlmm") return "Meteora DLMM";
  if (venue === "jupiter") return "Jupiter";
  if (venue === "orca") return "Orca Whirlpools";
  if (venue === "raydium-v4") return "Raydium AMM v4";
  return venue;
}

function accountsFor(venue: VenueId, mint: Mint): AccountMeta[] {
  const live = hookLive(mint);
  const included = passesHook(venue);
  const base: AccountMeta[] =
    venue === "primal-book"
      ? [
          { name: "User (signer)", present: true, note: "Pays or receives the quote" },
          { name: "Maker (signer)", present: true, note: "Inventory stays in this wallet" },
          { name: "User token account", present: true, note: "Token-2022 ATA" },
          { name: "Maker token account", present: true, note: "No protocol vault" },
          { name: "Mint", present: true, note: "Token-2022" },
          { name: "Token-2022 program", present: true, note: "TransferChecked" },
        ]
      : [
          { name: "User (signer)", present: true, note: "Swap authority" },
          { name: "Pool PDA", present: true, note: "seeds [pool, mint]" },
          { name: "Pool vault ATA", present: true, note: "Custodied inventory" },
          { name: "User token account", present: true, note: "Token-2022 ATA" },
          { name: "Mint", present: true, note: "Token-2022" },
          { name: "Token-2022 program", present: true, note: "TransferChecked" },
        ];
  if (!live) {
    base.push({
      name: "Hook program",
      present: false,
      note: mint.hookRevoked ? "Revoked on the mint. Not required." : "No transfer hook on this mint.",
    });
    return base;
  }
  base.push(
    {
      name: "Hook program (Primal)",
      present: included,
      note: included ? "Passed through to Token-2022" : "Missing. The hook cannot run.",
    },
    {
      name: "ExtraAccountMetaList",
      present: included,
      note: included ? "Resolved at execution, not hardcoded" : "Missing from this venue's account list.",
    },
    {
      name: hookExtra(mint),
      present: included,
      note: included ? "Hook extra meta" : "The hook would reject without it.",
    },
  );
  return base;
}

function result(
  ok: boolean,
  code: string,
  summary: string,
  steps: TraceStep[],
  accounts: AccountMeta[],
  youSolDelta = "0",
  youTokenDelta = "0",
): Result {
  return { ok, code, summary, steps, accounts, youSolDelta, youTokenDelta };
}

function fail(
  code: string,
  summary: string,
  steps: TraceStep[],
  accounts: AccountMeta[],
): { chain: null; result: Result } {
  return { chain: null, result: result(false, code, summary, steps, accounts) };
}

function policyBlock(mint: Mint, venue: VenueId): { code: string; summary: string; detail: string } | null {
  if (venue === "raydium-v4") {
    return {
      code: "NO_TOKEN_2022",
      summary: "Raydium AMM v4 cannot move Token-2022.",
      detail: "The program CPIs the original SPL token program. Extension mints are rejected before a hook or a delegate is considered.",
    };
  }
  if (mint.delegate === "eoa" && CUSTODIAL.has(venue)) {
    return {
      code: "PD_EOA",
      summary: "Refused. Permanent delegate is a key, not the program.",
      detail:
        "That key can Transfer from any token account of this mint, including a pool vault, with no policy and no program in the way. An immutable venue cannot fix an authority that sits outside it.",
    };
  }
  if (mint.delegate === "program" && venue !== "primal-amm" && CUSTODIAL.has(venue)) {
    return {
      code: "PD_UNINTEGRATED",
      summary: "This venue refuses every permanent delegate, including a program PDA.",
      detail:
        "The delegate is already the immutable Primal program, so a vault-drain instruction does not exist. This venue still has no code path that accepts the extension.",
    };
  }
  const live = hookLive(mint);
  if (live && mint.transferFeeBps > 0 && venue === "meteora-dbc") {
    return {
      code: "HOOK_PLUS_FEE",
      summary: "DBC cannot combine a transfer hook with a transfer-fee extension.",
      detail: "createConfigWithTransferHook does not take transferFeeParameters. The curve never opens.",
    };
  }
  if (live && venue === "jupiter") {
    return {
      code: "NO_ROUTE",
      summary: "Jupiter has no route that keeps this hook.",
      detail: "The aggregator can only chain a pool that already passes hook accounts. Existing ones either revoke the hook at graduation or are not this program.",
    };
  }
  if (live && venue === "raydium-cpmm") {
    return {
      code: "HOOK_NOT_REGISTERED",
      summary: "Raydium CPMM rejects this hook.",
      detail: "A transfer hook is allowed only if Raydium has registered the mint. This one is not. The swap account list never reaches the hook.",
    };
  }
  if (live && venue === "orca") {
    return {
      code: "NO_TOKEN_BADGE",
      summary: "Orca has no TokenBadge for this mint.",
      detail: "Whirlpool swaps do not append the hook program or the extra-account metas.",
    };
  }
  if (live && venue === "meteora-dlmm") {
    return {
      code: "HOOK_REJECTED",
      summary: "DLMM will not settle a live transfer hook.",
      detail: "Hooked mints reach DLMM only after the hook has been revoked. That graduation step deletes the extension.",
    };
  }
  return null;
}

function allowlistBlocks(mint: Mint, receiver: "you" | "pool" | "maker"): boolean {
  return hookLive(mint) && mint.hook === "allowlist" && !mint.allowlist.includes(receiver);
}

function credit(map: Record<string, string>, key: string, delta: bigint) {
  map[key] = (bi(map[key]) + delta).toString();
}

export function settle(chain: Chain, req: TradeRequest): { chain: Chain | null; result: Result } {
  const mint = mintOf(chain, req.mintId);
  if (!mint) return fail("NO_MINT", "Unknown mint.", [], []);
  const accounts = accountsFor(req.venue, mint);
  const amount = bi(req.amount);
  if (amount <= 0n) return fail("EMPTY", "Enter an amount.", [{ title: "Amount", detail: "The instruction would be a zero transfer.", status: "fail" }], accounts);
  const blocked = policyBlock(mint, req.venue);
  if (blocked) {
    return fail(blocked.code, blocked.summary, [{ title: "Venue refused the mint", detail: blocked.detail, status: "fail" }], accounts);
  }
  if (req.venue === "primal-book") return book(chain, mint, req.side, amount, accounts);
  return amm(chain, mint, req.venue, req.side, amount, accounts);
}

function amm(
  chain: Chain,
  mint: Mint,
  venue: VenueId,
  side: Side,
  amount: bigint,
  accounts: AccountMeta[],
): { chain: Chain | null; result: Result } {
  const pool = chain.pools[mint.id];
  if (!pool) {
    return fail(
      "NO_POOL",
      "No custodial pool for this mint.",
      [{ title: "Nothing to custody", detail: mint.delegate === "eoa" ? "Primal will not open a vault while an EOA holds permanent delegate." : "This mint has no pool.", status: "fail" }],
      accounts,
    );
  }
  const receiver = side === "buy" ? "you" : "pool";
  if (allowlistBlocks(mint, receiver)) {
    return fail(
      "ALLOWLIST",
      "Hook rejected the transfer.",
      [{ title: "Allowlist check failed", detail: `${receiver === "you" ? "Your wallet" : "The pool"} is not on the allowlist PDA. Token-2022 aborts. Nothing moves.`, status: "fail" }],
      accounts,
    );
  }

  const draft = clone(chain);
  const draftMint = mintOf(draft, mint.id)!;
  const draftPool = draft.pools[mint.id];
  const youSolBefore = bi(draft.sol.you);
  const youTokBefore = bi(draft.tokens[mint.id].you);

  if (side === "buy") {
    if (bi(draft.sol.you) < amount) {
      return fail("INSUFFICIENT", "Not enough SOL.", [{ title: "Balance", detail: "Your SOL balance is below the amount.", status: "fail" }], accounts);
    }
    const royalty = hookLamports(draftMint, amount);
    const curveIn = amount - royalty;
    if (curveIn <= 0n) return fail("HOOK_CONSUMES", "The hook payment consumes the input.", [], accounts);
    const protocol = (curveIn * FEE) / 10_000n;
    const effective = curveIn - protocol;
    const tokenRes = bi(draftPool.token);
    const solRes = bi(draftPool.sol);
    const nextToken = (tokenRes * solRes) / (solRes + effective);
    const tokenOut = tokenRes - nextToken;
    if (tokenOut <= 0n || tokenOut >= tokenRes) return fail("DUST", "The curve returned no tokens.", [], accounts);
    const withheld = (tokenOut * BigInt(draftMint.transferFeeBps)) / 10_000n;
    const net = tokenOut - withheld;
    credit(draft.sol, "you", -amount);
    credit(draft.sol, "creator", royalty);
    draftPool.sol = (solRes + curveIn).toString();
    draftPool.token = (tokenRes - tokenOut).toString();
    credit(draft.tokens[mint.id], "you", net);
    credit(draft.tokens[mint.id], "creator", withheld);
    draftMint.tradeCount += 1;
    draftMint.refPrice = spot(draft, mint.id);
    if (venue === "meteora-dbc") draftMint.dbcVolume = (bi(draftMint.dbcVolume) + amount).toString();
    return done(draft, draftMint, youSolBefore, youTokBefore, tradeSteps(draftMint, venue, "buy", amount, net, royalty, withheld, protocol), accounts);
  }

  if (bi(draft.tokens[mint.id].you) < amount) {
    return fail("INSUFFICIENT", "Not enough tokens.", [{ title: "Balance", detail: "Your token balance is below the amount.", status: "fail" }], accounts);
  }
  const withheld = (amount * BigInt(draftMint.transferFeeBps)) / 10_000n;
  const arrived = amount - withheld;
  if (arrived <= 0n) return fail("FEE_CONSUMES", "The transfer fee consumes the sell.", [], accounts);
  const tokenRes = bi(draftPool.token);
  const solRes = bi(draftPool.sol);
  const solOut = solRes - (tokenRes * solRes) / (tokenRes + arrived);
  if (solOut <= 0n) return fail("DUST", "The curve returned no SOL.", [], accounts);
  const protocol = (solOut * FEE) / 10_000n;
  const netSol = solOut - protocol;
  const royalty = hookLamports(draftMint, netSol);
  if (royalty >= netSol) return fail("HOOK_CONSUMES", "The hook payment consumes the output.", [], accounts);
  const youGet = netSol - royalty;
  credit(draft.tokens[mint.id], "you", -amount);
  credit(draft.tokens[mint.id], "creator", withheld);
  credit(draft.sol, "you", youGet);
  credit(draft.sol, "creator", royalty);
  draftPool.token = (tokenRes + arrived).toString();
  draftPool.sol = (solRes - netSol).toString();
  draftMint.tradeCount += 1;
  draftMint.refPrice = spot(draft, mint.id);
  if (venue === "meteora-dbc") draftMint.dbcVolume = (bi(draftMint.dbcVolume) + youGet).toString();
  return done(draft, draftMint, youSolBefore, youTokBefore, tradeSteps(draftMint, venue, "sell", amount, youGet, royalty, withheld, protocol), accounts);
}

function book(
  chain: Chain,
  mint: Mint,
  side: Side,
  amount: bigint,
  accounts: AccountMeta[],
): { chain: Chain | null; result: Result } {
  const receiver = side === "buy" ? "you" : "maker";
  if (allowlistBlocks(mint, receiver)) {
    return fail("ALLOWLIST", "Hook rejected the transfer.", [{ title: "Allowlist check failed", detail: "The receiving wallet is not on the allowlist. The match does not settle.", status: "fail" }], accounts);
  }
  const draft = clone(chain);
  const draftMint = mintOf(draft, mint.id)!;
  const youSolBefore = bi(draft.sol.you);
  const youTokBefore = bi(draft.tokens[mint.id].you);
  const steps: TraceStep[] = [
    { title: "Claw Book match", detail: "No vault is created. Token-2022 moves wallet to wallet, with the hook accounts on the token leg.", status: "info" },
  ];

  if (side === "buy") {
    if (bi(draft.sol.you) < amount) {
      return fail("INSUFFICIENT", "Not enough SOL.", [{ title: "Balance", detail: "Your SOL balance is below the amount.", status: "fail" }], accounts);
    }
    let budget = amount;
    let received = 0n;
    const asks = draft.orders
      .filter((order) => order.mintId === mint.id && order.side === "ask" && bi(order.amount) > 0n)
      .sort((a, b) => cmp(a.price, b.price));
    for (const ask of asks) {
      if (budget === 0n) break;
      const price = bi(ask.price);
      if (price <= 0n) continue;
      let fill = (budget * U6) / price;
      if (fill > bi(ask.amount)) fill = bi(ask.amount);
      if (fill > bi(draft.tokens[mint.id].maker)) fill = bi(draft.tokens[mint.id].maker);
      if (fill <= 0n) continue;
      let quote = (fill * price) / U6;
      if (quote > budget) {
        quote = budget;
        fill = (quote * U6) / price;
        quote = (fill * price) / U6;
      }
      const royalty = hookLamports(draftMint, quote);
      if (royalty >= quote) continue;
      const withheld = (fill * BigInt(draftMint.transferFeeBps)) / 10_000n;
      const net = fill - withheld;
      credit(draft.sol, "you", -quote);
      credit(draft.sol, "maker", quote - royalty);
      credit(draft.sol, "creator", royalty);
      credit(draft.tokens[mint.id], "maker", -fill);
      credit(draft.tokens[mint.id], "you", net);
      credit(draft.tokens[mint.id], "creator", withheld);
      ask.amount = (bi(ask.amount) - fill).toString();
      budget -= quote;
      received += net;
      draftMint.refPrice = price.toString();
      steps.push({ title: "Fill", detail: "Maker is the transfer authority, so the hook's SOL payment comes from the maker.", status: "ok" });
    }
    if (received === 0n) {
      return fail("BOOK_EMPTY", "No ask could fill.", [{ title: "Book", detail: "No maker has both the tokens and the SOL the hook requires.", status: "fail" }], accounts);
    }
    draftMint.tradeCount += 1;
    steps.push(...hookNotes(draftMint));
    return done(draft, draftMint, youSolBefore, youTokBefore, steps, accounts);
  }

  if (bi(draft.tokens[mint.id].you) < amount) {
    return fail("INSUFFICIENT", "Not enough tokens.", [{ title: "Balance", detail: "Your token balance is below the amount.", status: "fail" }], accounts);
  }
  let remaining = amount;
  let solGot = 0n;
  const bids = draft.orders
    .filter((order) => order.mintId === mint.id && order.side === "bid" && bi(order.amount) > 0n)
    .sort((a, b) => cmp(b.price, a.price));
  for (const bid of bids) {
    if (remaining === 0n) break;
    const price = bi(bid.price);
    if (price <= 0n) continue;
    let fill = remaining < bi(bid.amount) ? remaining : bi(bid.amount);
    let quote = (fill * price) / U6;
    if (quote > bi(draft.sol.maker)) {
      quote = bi(draft.sol.maker);
      fill = (quote * U6) / price;
      quote = (fill * price) / U6;
    }
    if (fill <= 0n || quote <= 0n) continue;
    const royalty = hookLamports(draftMint, quote);
    if (royalty >= quote) continue;
    const withheld = (fill * BigInt(draftMint.transferFeeBps)) / 10_000n;
    credit(draft.tokens[mint.id], "you", -fill);
    credit(draft.tokens[mint.id], "maker", fill - withheld);
    credit(draft.tokens[mint.id], "creator", withheld);
    credit(draft.sol, "maker", -quote);
    credit(draft.sol, "you", quote - royalty);
    credit(draft.sol, "creator", royalty);
    bid.amount = (bi(bid.amount) - fill).toString();
    remaining -= fill;
    solGot += quote - royalty;
    draftMint.refPrice = price.toString();
    steps.push({ title: "Fill", detail: "You are the transfer authority, so the hook's SOL payment comes out of your proceeds.", status: "ok" });
  }
  if (solGot === 0n) {
    return fail("BOOK_EMPTY", "No bid could fill.", [{ title: "Book", detail: "No maker has the SOL to lift that size.", status: "fail" }], accounts);
  }
  draftMint.tradeCount += 1;
  steps.push(...hookNotes(draftMint));
  return done(draft, draftMint, youSolBefore, youTokBefore, steps, accounts);
}

function hookNotes(mint: Mint): TraceStep[] {
  if (!hookLive(mint)) {
    return [{
      title: "Hook is not on the mint",
      detail: mint.hookRevoked
        ? "The extension was revoked. Primal cannot keep a hook the mint no longer has — which is why this program never revokes one."
        : "No transfer hook is configured.",
      status: "info",
    }];
  }
  const lines: TraceStep[] = [{
    title: "Hook returned success",
    detail: "Token-2022 CPId Primal with both token accounts, the mint, the authority, the meta list, and the extra accounts. The PDA still holds hook authority. Nothing in the binary can point it elsewhere.",
    status: "ok",
  }];
  if (mint.delegate === "program") {
    lines.push({
      title: "Delegate did not sign this trade",
      detail: "Permanent delegate stays unused on a swap. Only primal_enforce can make that PDA sign, and only for a recorded breach, and never for a vault.",
      status: "info",
    });
  }
  if (mint.hook === "antibot") {
    lines.push({
      title: "Antibot window",
      detail: `${mint.tradeCount} transfer${mint.tradeCount === 1 ? "" : "s"} counted. The high surcharge covers the first ${mint.antibotWindow}.`,
      status: "info",
    });
  }
  return lines;
}

function tradeSteps(
  mint: Mint,
  venue: VenueId,
  side: Side,
  amountIn: bigint,
  received: bigint,
  royalty: bigint,
  withheld: bigint,
  protocol: bigint,
): TraceStep[] {
  const venueLine =
    venue === "meteora-dbc"
      ? "DBC swap2_with_transfer_hook. This path exists only while their curve is open. Migration is a different instruction, and it deletes the hook."
      : venue === "primal-amm"
        ? "Primal swap. The hook accounts are part of the instruction. Hook authority remains the program PDA."
        : `${venueName(venue)} settled ${hookLive(mint) ? "while the hook is still on the mint." : "without a hook account. None was required."}`;
  const steps: TraceStep[] = [
    { title: "Instruction", detail: venueLine, status: "ok" },
    {
      title: side === "buy" ? "Quote in" : "Tokens in",
      detail: `${amountIn.toString()} base units. Protocol fee ${protocol.toString()} lamports stays in the pool and is excluded from the invariant.`,
      status: "info",
    },
  ];
  if (royalty > 0n) {
    steps.push({
      title: "Hook side-payment",
      detail: `${royalty.toString()} lamports moved to the creator. TransferChecked's token amount was not edited — a hook cannot change it.`,
      status: "ok",
    });
  }
  if (withheld > 0n) {
    steps.push({
      title: "Transfer-fee extension",
      detail: `${withheld.toString()} base units withheld. That cut is the fee extension, not the hook.`,
      status: "info",
    });
  }
  steps.push({
    title: "Received",
    detail: hookLive(mint) ? `${received.toString()} base units credited. The hook program returned Ok.` : `${received.toString()} base units credited.`,
    status: "ok",
  });
  steps.push(...hookNotes(mint));
  if (venue === "meteora-dbc" && hookLive(mint)) {
    steps.push({
      title: "Curve is temporary",
      detail: bi(mint.dbcVolume) >= DBC_THRESHOLD
        ? "Migration threshold reached. Their program contains migrate, which uses the hook authority and revokes it."
        : "When the curve fills, DBC migrate revokes the hook so a normal pool can list the mint. Primal's binary has no migrate.",
      status: "info",
    });
  }
  return steps;
}

function done(
  draft: Chain,
  mint: Mint,
  youSolBefore: bigint,
  youTokBefore: bigint,
  steps: TraceStep[],
  accounts: AccountMeta[],
): { chain: Chain; result: Result } {
  const youSolDelta = (bi(draft.sol.you) - youSolBefore).toString();
  const youTokenDelta = (bi(draft.tokens[mint.id].you) - youTokBefore).toString();
  const summary = bi(youTokenDelta) < 0n ? "Settled. Tokens left your wallet under the hook." : "Settled. The hook ran, and the program still holds it.";
  return { chain: draft, result: result(true, "SETTLED", summary, steps, accounts, youSolDelta, youTokenDelta) };
}

export function enforce(
  chain: Chain,
  mintId: string,
  target: EnforceTarget,
  reason: EnforceReason,
  amountRaw: string,
): { chain: Chain | null; result: Result } {
  const mint = mintOf(chain, mintId);
  if (!mint) return fail("NO_MINT", "Unknown mint.", [], []);
  const accounts: AccountMeta[] = [
    {
      name: "Permanent delegate",
      present: mint.delegate !== "none",
      note: mint.delegate === "program" ? "PDA seeds [permanent-delegate, mint]" : mint.delegate === "eoa" ? "EOA signature, no policy account" : "Not configured",
    },
    { name: "Token-2022 program", present: true, note: "TransferChecked with the delegate as authority" },
    { name: "Source token account", present: true, note: target === "pool" ? "Pool vault" : target === "vault" ? "Foreign vault" : "Your ATA" },
    { name: "Destination", present: true, note: mint.delegate === "eoa" ? "Delegate wallet" : "Program coffer" },
  ];
  if (mint.delegate === "none") {
    return fail("NO_DELEGATE", "This mint has no permanent delegate.", [{ title: "Nothing to sign with", detail: "A transfer hook cannot move tokens on its own. Enforcement needs a delegate, and here that delegate is intentionally absent.", status: "fail" }], accounts);
  }
  const amount = bi(amountRaw);
  if (amount <= 0n) return fail("EMPTY", "Enter an amount to enforce.", [], accounts);

  if (mint.delegate === "program") {
    if (reason === "discretion") {
      return fail("NOT_IN_BINARY", "That instruction is not in the program.", [{
        title: "Immutable binary",
        detail: "primal_enforce accepts a recorded breach only. There is no admin seize. Upgrade authority is None, so nobody can add one.",
        status: "fail",
      }], accounts);
    }
    if (target !== "you") {
      return fail("VAULT_EXEMPT", "The program will not sign for a vault.", [{
        title: "Source rejected",
        detail: "primal_enforce refuses the pool vault and any foreign AMM account. The PDA holds permanent delegate, and the binary never uses it on those sources. A pool can custody this mint.",
        status: "fail",
      }], accounts);
    }
    if (!mint.breach.includes("you")) {
      return fail("NO_BREACH", "No policy breach is recorded for your wallet.", [{
        title: "Delegate stayed quiet",
        detail: "The PDA signs only when a breach account says so. Discretion is not an instruction.",
        status: "fail",
      }], accounts);
    }
  }

  const draft = clone(chain);
  const draftMint = mintOf(draft, mint.id)!;
  let sourceBalance: bigint;
  if (target === "pool") {
    const pool = draft.pools[mint.id];
    if (!pool) return fail("NO_POOL", "This mint has no pool vault.", [], accounts);
    sourceBalance = bi(pool.token);
  } else {
    const key: Wallet = target === "you" ? "you" : "vault";
    sourceBalance = bi(draft.tokens[mint.id][key]);
  }
  const moved = amount > sourceBalance ? sourceBalance : amount;
  if (moved <= 0n) return fail("EMPTY_SOURCE", "That account has nothing to take.", [], accounts);

  const withheld = (moved * BigInt(draftMint.transferFeeBps)) / 10_000n;
  const net = moved - withheld;
  const notional = (moved * bi(draftMint.refPrice)) / U6;
  const royalty = hookLamports(draftMint, notional);
  const payer: Wallet = mint.delegate === "eoa" ? "delegate" : "treasury";
  if (royalty > 0n && bi(draft.sol[payer]) < royalty) {
    return fail("HOOK_UNFUNDED", "The hook rejected the enforcement transfer.", [{
      title: "Royalty unpaid",
      detail: "A permanent-delegate transfer is still a transfer. The hook required the SOL side-payment, the signer did not have it, and Token-2022 reverted.",
      status: "fail",
    }], accounts);
  }

  if (target === "pool") draft.pools[mint.id].token = (sourceBalance - moved).toString();
  else credit(draft.tokens[mint.id], target === "you" ? "you" : "vault", -moved);
  credit(draft.tokens[mint.id], mint.delegate === "eoa" ? "delegate" : "treasury", net);
  credit(draft.tokens[mint.id], "creator", withheld);
  if (royalty > 0n) {
    credit(draft.sol, payer, -royalty);
    credit(draft.sol, "creator", royalty);
  }
  draftMint.tradeCount += 1;
  return {
    chain: draft,
    result: result(
      true,
      mint.delegate === "program" ? "ENFORCED" : "SEIZED",
      mint.delegate === "program" ? "Enforced under the recorded breach." : "Seized. An EOA delegate does not need a reason.",
      [
        {
          title: mint.delegate === "program" ? "PDA signed" : "EOA signed",
          detail: mint.delegate === "program"
            ? "Token-2022 accepted the program PDA as permanent delegate. Seeds [permanent-delegate, mint]. No user signature. The source was a wallet, which the instruction allows."
            : "Token-2022 accepted the EOA as permanent delegate. No policy account exists to check, so the vault is as available as your wallet.",
          status: mint.delegate === "program" ? "ok" : "fail",
        },
        {
          title: "Moved",
          detail: `${moved.toString()} base units left the source. ${net.toString()} arrived after the transfer fee.`,
          status: "info",
        },
        {
          title: "Hook still ran",
          detail: hookLive(draftMint) ? "The delegate does not bypass a transfer hook. The extra accounts were attached." : "No live hook on this transfer.",
          status: "info",
        },
      ],
      accounts,
      (bi(draft.sol.you) - bi(chain.sol.you)).toString(),
      (bi(draft.tokens[mint.id].you) - bi(chain.tokens[mint.id].you)).toString(),
    ),
  };
}

export function recordBreach(chain: Chain, mintId: string, on: boolean): Chain {
  const draft = clone(chain);
  const mint = mintOf(draft, mintId);
  if (!mint) return chain;
  mint.breach = on ? Array.from(new Set<Wallet>([...mint.breach, "you"])) : mint.breach.filter((wallet) => wallet !== "you");
  return draft;
}

export function setAllowlisted(chain: Chain, mintId: string, on: boolean): Chain {
  const draft = clone(chain);
  const mint = mintOf(draft, mintId);
  if (!mint) return chain;
  mint.allowlist = on ? (mint.allowlist.includes("you") ? mint.allowlist : [...mint.allowlist, "you"]) : mint.allowlist.filter((entry) => entry !== "you");
  return draft;
}

export function refuseStrip(): Result {
  return result(false, "NOT_IN_BINARY", "Primal cannot revoke this hook.", [
    {
      title: "No such instruction",
      detail: "Hook authority is the program PDA, seeds [hook-authority, mint]. The binary does not contain SetTransferHook or migrate. Upgrade authority is None, so that instruction cannot be added. The authority is held, and it cannot be exercised.",
      status: "fail",
    },
  ], [
    { name: "Hook authority PDA", present: true, note: "Held by the program" },
    { name: "SetTransferHook", present: false, note: "Not in the binary" },
    { name: "Upgrade authority", present: false, note: "None" },
  ]);
}

export function stripHookDbc(chain: Chain, mintId: string): { chain: Chain | null; result: Result } {
  const mint = mintOf(chain, mintId);
  if (!mint) return fail("NO_MINT", "Unknown mint.", [], []);
  if (!hookLive(mint)) {
    return fail("ALREADY", "The hook is already gone.", [{ title: "Nothing to revoke", detail: "The mint has no live transfer hook.", status: "info" }], []);
  }
  const draft = clone(chain);
  const draftMint = mintOf(draft, mintId)!;
  draftMint.hookRevoked = true;
  return {
    chain: draft,
    result: result(true, "HOOK_REVOKED", "DBC migration revoked the hook.", [
      {
        title: "Their program used the authority",
        detail: "The hook program is set to none and the hook authority is cleared. Other pools can list the mint. The royalty, allowlist, or antibot rule is gone everywhere, because the extension is gone.",
        status: "fail",
      },
      {
        title: "Why Primal does not do this",
        detail: "Holding the authority on an immutable program is the opposite instruction set. The hook stays, and no key can retarget it.",
        status: "info",
      },
    ], accountsFor("meteora-dbc", draftMint)),
  };
}

export function fastForwardCurve(chain: Chain, mintId: string): Chain {
  const draft = clone(chain);
  const mint = mintOf(draft, mintId);
  if (!mint) return chain;
  mint.dbcVolume = DBC_THRESHOLD.toString();
  return draft;
}

function ladder(mintId: string, ref: bigint, size: bigint, start: number): Order[] {
  const levels: Array<{ side: "ask" | "bid"; bps: bigint; amount: bigint }> = [
    { side: "ask", bps: 10_000n, amount: size },
    { side: "ask", bps: 10_300n, amount: size / 2n },
    { side: "ask", bps: 10_800n, amount: size / 4n },
    { side: "bid", bps: 9_700n, amount: size },
    { side: "bid", bps: 9_200n, amount: size / 2n },
  ];
  return levels.map((level, index) => ({
    id: `${mintId}-f${start + index}`,
    mintId,
    side: level.side,
    amount: level.amount.toString(),
    price: ((ref * level.bps) / 10_000n).toString(),
  }));
}

export function forge(chain: Chain, spec: ForgeSpec): { chain: Chain; id: string } | { error: string } {
  const symbol = spec.symbol.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,7}$/.test(symbol)) return { error: "Symbol needs 2–8 letters or numbers." };
  if (chain.mints.some((mint) => mint.symbol === symbol)) return { error: "That symbol already exists." };
  const name = spec.name.trim();
  if (name.length < 2) return { error: "Give the mint a name." };
  const id = `${symbol.toLowerCase()}-${chain.mints.length}`;
  const ref = 40_000n;
  const draft = clone(chain);
  draft.mints.push({
    id,
    symbol,
    name,
    hook: spec.hook,
    royaltyBps: spec.hook === "royalty" ? clampBps(spec.royaltyBps) : 0,
    antibotHighBps: spec.hook === "antibot" ? clampBps(spec.antibotHighBps || 800) : 800,
    antibotLowBps: 50,
    antibotWindow: 8,
    tradeCount: 0,
    transferFeeBps: clampBps(spec.transferFeeBps),
    delegate: spec.delegate,
    allowlist: ["you", "maker", "creator", "delegate", "treasury", "vault", "pool"],
    breach: [],
    hookRevoked: false,
    dbcVolume: "0",
    refPrice: ref.toString(),
  });
  const size = 80_000n * U6;
  draft.tokens[id] = {
    you: (25_000n * U6).toString(),
    maker: (400_000n * U6).toString(),
    creator: (10_000n * U6).toString(),
    delegate: "0",
    treasury: "0",
    vault: (spec.delegate === "eoa" ? 200_000n * U6 : 40_000n * U6).toString(),
  };
  if (spec.delegate !== "eoa") {
    draft.pools[id] = { token: (1_000_000n * U6).toString(), sol: (40n * 1_000_000_000n).toString() };
  }
  draft.orders.push(...ladder(id, ref, size, draft.orders.length));
  return { chain: draft, id };
}

function clampBps(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(2_500, Math.round(value)));
}

export function curveReady(mint: Mint): boolean {
  return bi(mint.dbcVolume) >= DBC_THRESHOLD;
}

export function dbcProgress(mint: Mint): number {
  const raw = Number((bi(mint.dbcVolume) * 10_000n) / DBC_THRESHOLD);
  return Math.max(0, Math.min(10_000, raw));
}
