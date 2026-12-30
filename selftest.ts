import { enforce, forge, refuseStrip, settle, setAllowlisted, stripHookDbc } from "./engine";
import { recordBreach } from "./engine";
import { initialChain } from "./seed";

function assert(cond: unknown, message: string) {
  if (!cond) throw new Error(message);
}

const chain = initialChain();
const buy = (mintId: string, venue: Parameters<typeof settle>[1]["venue"], sol = "500000000") =>
  settle(chain, { mintId, venue, side: "buy", amount: sol });

const royal = buy("royal", "primal-amm");
if (!royal.chain) throw new Error("royal chain");
assert(BigInt(royal.chain.sol.creator) > BigInt(chain.sol.creator), "royalty paid");
assert(royal.chain.mints.find((m) => m.id === "royal")?.hookRevoked === false, "hook stays");
assert(royal.result.accounts.some((a) => a.name.startsWith("Hook program") && a.present), "hook account present");

const ray = buy("royal", "raydium-cpmm");
assert(!ray.result.ok && ray.result.code === "HOOK_NOT_REGISTERED", "raydium rejects hook");
assert(ray.result.accounts.some((a) => a.name.startsWith("Hook program") && !a.present), "hook account missing");

const dbc = buy("royal", "meteora-dbc");
assert(dbc.result.ok, "dbc runs hook on the curve");

const stripped = stripHookDbc(chain, "royal");
assert(stripped.chain?.mints.find((m) => m.id === "royal")?.hookRevoked === true, "dbc revoke mutates");
const after = settle(stripped.chain!, { mintId: "royal", venue: "raydium-cpmm", side: "buy", amount: "500000000" });
assert(after.result.ok, "raydium works only after the hook is gone");
const still = refuseStrip();
assert(!still.ok && still.code === "NOT_IN_BINARY", "primal cannot strip");

const gate = buy("gate", "primal-amm");
assert(gate.result.ok, "program delegate can be pooled");
const gateRay = buy("gate", "raydium-cpmm");
assert(gateRay.result.code === "PD_UNINTEGRATED", "legacy venues still refuse program delegate");
const blocked = setAllowlisted(chain, "gate", false);
const denied = settle(blocked, { mintId: "gate", venue: "primal-amm", side: "buy", amount: "500000000" });
assert(denied.result.code === "ALLOWLIST", "allowlist hook rejects");

const quiet = enforce(chain, "gate", "you", "breach", "1000000000");
assert(quiet.result.code === "NO_BREACH", "no discretionary path");
const flagged = recordBreach(chain, "gate", true);
const claw = enforce(flagged, "gate", "you", "breach", "1000000000");
assert(claw.result.ok, "breach enforce");
assert(BigInt(claw.chain!.tokens.gate.you) < BigInt(flagged.tokens.gate.you), "tokens moved");
const vaultTry = enforce(flagged, "gate", "pool", "breach", "1000000000");
assert(vaultTry.result.code === "VAULT_EXEMPT", "vault exempt");
assert(enforce(flagged, "gate", "you", "discretion", "1000000000").result.code === "NOT_IN_BINARY", "discretion absent");

const keyAmm = buy("key", "primal-amm");
assert(keyAmm.result.code === "PD_EOA", "eoa delegate refused by amm");
const keyBook = buy("key", "primal-book");
assert(keyBook.result.ok, "book settles eoa mint");
const seized = enforce(chain, "key", "vault", "discretion", "250000000000");
assert(seized.result.ok && seized.chain!.tokens.key.vault === "0", "eoa drains foreign vault");

const fee = buy("fee", "raydium-cpmm");
assert(fee.result.ok, "transfer fee routes on cpmm");
assert(fee.result.steps.some((s) => s.title.startsWith("Transfer-fee")), "fee called out");

const issued = forge(chain, {
  symbol: "SIREN",
  name: "Antibot",
  hook: "antibot",
  royaltyBps: 0,
  transferFeeBps: 0,
  delegate: "program",
  antibotHighBps: 800,
});
assert("chain" in issued, "forge");

console.log("primal selftest ok");
