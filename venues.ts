import type { VenueId, VenueInfo } from "./types";

export const VENUES: VenueInfo[] = [
  {
    id: "primal-amm",
    name: "Primal Hook AMM",
    group: "primal",
    line: "Constant-product pool. Every swap appends the hook program and the extra-account metas. A permanent delegate is accepted only when it is this immutable program — the binary has no instruction that signs a transfer out of a vault.",
    hook: "Runs, and cannot be removed",
    delegate: "Program PDA only",
    fee: "Alongside the hook",
  },
  {
    id: "primal-book",
    name: "Primal Claw Book",
    group: "primal",
    line: "Wallet to wallet, for mints whose delegate is still an EOA. Inventory never sits where that key can seize it. Hook accounts are still attached to both legs.",
    hook: "Runs on both legs",
    delegate: "No custody",
    fee: "Withheld on the token leg",
  },
  {
    id: "raydium-v4",
    name: "Raydium AMM v4",
    group: "existing",
    line: "No Token-2022 path. The pool program speaks the original token program only.",
    hook: "No",
    delegate: "No",
    fee: "No",
  },
  {
    id: "raydium-cpmm",
    name: "Raydium CPMM",
    group: "existing",
    line: "Transfer-fee Token-2022 works. A live hook is rejected unless Raydium registered the mint. Any permanent delegate — key or program — is refused, because the swap never learned the difference.",
    hook: "Rejected unless registered",
    delegate: "Refused",
    fee: "Supported",
  },
  {
    id: "orca",
    name: "Orca Whirlpools",
    group: "existing",
    line: "Needs a TokenBadge from a manual review. The whirlpool swap has no hook program and no extra-account metas in its account list.",
    hook: "No badge, no accounts",
    delegate: "Refused",
    fee: "Supported with a badge",
  },
  {
    id: "meteora-dlmm",
    name: "Meteora DLMM",
    group: "existing",
    line: "Does not append hook accounts. DBC graduates by deleting the hook, which is the only reason a hooked mint can show up here later.",
    hook: "Rejected while live",
    delegate: "Refused",
    fee: "Supported",
  },
  {
    id: "meteora-dbc",
    name: "Meteora DBC",
    group: "existing",
    line: "Calls the hook on the bonding curve only, and not together with a transfer fee. Migration is an instruction in their program: it uses the hook authority and revokes it. A permanent delegate is refused outright.",
    hook: "Curve only, then revoked",
    delegate: "Refused",
    fee: "Blocked while the hook is on",
  },
  {
    id: "jupiter",
    name: "Jupiter",
    group: "existing",
    line: "An aggregator. It can only route a pool that already settles the mint. No hooked pool that keeps its hook means no route.",
    hook: "Only if a venue can",
    delegate: "No integrated pool",
    fee: "Routes fee-capable pools",
  },
];

export function venueInfo(id: VenueId): VenueInfo {
  const found = VENUES.find((v) => v.id === id);
  if (!found) throw new Error(`unknown venue ${id}`);
  return found;
}
