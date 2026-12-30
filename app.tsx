import { useEffect, useState } from "react";
import { settle, curveReady, dbcProgress, hookLive, spot, type ForgeSpec } from "@/lib/primal/engine";
import { formatPrice, formatSol, formatToken } from "@/lib/primal/format";
import { usePrimal } from "@/lib/primal/store";
import { VENUES } from "@/lib/primal/venues";
import {
  WALLET_LABEL,
  WALLETS,
  type EnforceTarget,
  type Mint,
  type Result,
  type Side,
  type VenueId,
} from "@/lib/primal/types";

const field =
  "min-h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-fg outline-none focus:border-copper";
const ghost =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm text-fg transition-colors hover:border-copper";
const primary =
  "inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-copper px-4 text-base font-medium text-ink transition-opacity hover:opacity-90 disabled:opacity-40";

function units(input: string, decimals: number): string | null {
  const s = input.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) return null;
  const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
  return (BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || "0")).toString();
}

function bps(value: number): string {
  return `${(value / 100).toFixed(2)}%`;
}

function hookLabel(mint: Mint): string {
  if (mint.hookRevoked) return "Hook revoked";
  if (mint.hook === "royalty") return `Royalty ${bps(mint.royaltyBps)}`;
  if (mint.hook === "allowlist") return "Allowlist";
  if (mint.hook === "antibot") return "Antibot";
  return "No hook";
}

function delegateLabel(mint: Mint): string {
  if (mint.delegate === "program") return "Program PDA";
  if (mint.delegate === "eoa") return "EOA key";
  return "None";
}

export function PrimalApp() {
  const tab = usePrimal((state) => state.tab);
  const setTab = usePrimal((state) => state.setTab);
  const reset = usePrimal((state) => state.reset);

  useEffect(() => {
    void usePrimal.persist.rehydrate();
  }, []);

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 16 16" className="h-4 w-4 text-copper" aria-hidden="true">
                  <path fill="currentColor" d="M1 1h14v7.5L8.5 15 1 9.2z" />
                </svg>
                <h1 className="text-xl font-semibold tracking-tight">PRIMAL</h1>
              </div>
              <p className="mt-1 max-w-xl text-sm text-muted">
                Token-2022 venue. The program holds hook authority and permanent delegate. The binary is immutable, so neither can be reassigned.
              </p>
            </div>
            <button type="button" className={ghost} onClick={reset}>
              Reset
            </button>
          </div>
          <div role="tablist" aria-label="Sections" className="grid grid-cols-3 gap-2">
            {(
              [
                ["trade", "Trade"],
                ["venues", "Venues"],
                ["forge", "Issue"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                id={`tab-${id}`}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`min-h-11 rounded-lg border text-sm font-medium ${tab === id ? "border-copper bg-copper text-ink" : "border-line bg-surface text-fg"}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-4">
        {tab === "trade" && <Trade />}
        {tab === "venues" && <Venues />}
        {tab === "forge" && <Forge />}
      </main>
    </div>
  );
}

function Trade() {
  const chain = usePrimal((state) => state.chain);
  const mintId = usePrimal((state) => state.mintId);
  const venue = usePrimal((state) => state.venue);
  const side = usePrimal((state) => state.side);
  const amount = usePrimal((state) => state.amount);
  const last = usePrimal((state) => state.last);
  const selectMint = usePrimal((state) => state.selectMint);
  const setVenue = usePrimal((state) => state.setVenue);
  const setSide = usePrimal((state) => state.setSide);
  const setAmount = usePrimal((state) => state.setAmount);
  const execute = usePrimal((state) => state.execute);

  const mint = chain.mints.find((item) => item.id === mintId) ?? chain.mints[0];
  const parsed = units(amount, side === "buy" ? 9 : 6);
  const preview = settle(chain, {
    mintId: mint.id,
    venue,
    side,
    amount: parsed ?? "0",
  });
  const shown: Result = last && last.mintId === mint.id ? last.result : preview.result;
  const price = spot(chain, mint.id);

  return (
    <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)_22rem] lg:items-start">
      <div className="order-1 min-w-0 lg:col-start-1 lg:row-start-1">
        <p className="mb-2 font-mono text-xs uppercase tracking-wide text-muted">Mints</p>
        <div className="scroll-row flex gap-2 overflow-x-auto lg:flex-col">
          {chain.mints.map((item) => {
            const on = item.id === mint.id;
            return (
              <button
                key={item.id}
                type="button"
                data-mint={item.symbol}
                onClick={() => selectMint(item.id)}
                className={`min-h-11 min-w-36 shrink-0 rounded-lg border px-3 py-2 text-left lg:w-full ${on ? "border-copper bg-surface-2" : "border-line bg-surface"}`}
              >
                <span className="block font-mono text-sm">{item.symbol}</span>
                <span className="block text-xs text-muted">{hookLabel(item)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <section className="order-2 min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <Authority mint={mint} />
        <p className="mt-4 text-sm text-pretty text-muted">{blurb(mint)}</p>

        <div className="mt-4 rounded-xl border border-line bg-surface p-3">
          <div className="grid grid-cols-2 gap-2">
            <SideButton current={side} value="buy" onClick={setSide} />
            <SideButton current={side} value="sell" onClick={setSide} />
          </div>
          <label className="mt-3 block text-xs uppercase tracking-wide text-muted" htmlFor="venue">
            Venue
          </label>
          <select id="venue" className={`${field} mt-1`} value={venue} onChange={(event) => setVenue(event.target.value as VenueId)}>
            <optgroup label="Primal">
              {VENUES.filter((item) => item.group === "primal").map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </optgroup>
            <optgroup label="As they work today">
              {VENUES.filter((item) => item.group === "existing").map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </optgroup>
          </select>
          <p className="mt-2 text-sm text-muted">{VENUES.find((item) => item.id === venue)?.line}</p>

          <label className="mt-3 block text-xs uppercase tracking-wide text-muted" htmlFor="amount">
            {side === "buy" ? "You spend, SOL" : `You sell, ${mint.symbol}`}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="amount"
              inputMode="decimal"
              className={`${field} font-mono tabular-nums`}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <button
              type="button"
              className={ghost}
              onClick={() => {
                if (side === "buy") setAmount(formatSol(chain.sol.you, 4).replace(/,/g, ""));
                else setAmount(formatToken(chain.tokens[mint.id].you, 2).replace(/,/g, ""));
              }}
            >
              Max
            </button>
          </div>
          <p className="mt-2 font-mono text-xs tabular-nums text-muted">
            Spot {formatPrice(price)} SOL · You {formatSol(chain.sol.you)} SOL · {formatToken(chain.tokens[mint.id].you)} {mint.symbol}
          </p>

          <Quote mint={mint} side={side} result={preview.result} />

          <button id="execute" type="button" className={`${primary} mt-3`} onClick={execute} disabled={!parsed || parsed === "0"}>
            {preview.result.ok ? `${side === "buy" ? "Buy" : "Sell"} ${mint.symbol}` : "Submit — venue will reject"}
          </button>
        </div>

        <Policy mint={mint} />
      </section>

      <Trace title={last && last.mintId === mint.id ? last.title : "This quote"} result={shown} />

      <Balances mint={mint} />
    </div>
  );
}

function SideButton({ current, value, onClick }: { current: Side; value: Side; onClick: (side: Side) => void }) {
  const on = current === value;
  return (
    <button
      type="button"
      className={`min-h-11 rounded-lg border text-sm font-medium ${on ? "border-copper bg-copper text-ink" : "border-line bg-bg text-fg"}`}
      onClick={() => onClick(value)}
    >
      {value === "buy" ? "Buy" : "Sell"}
    </button>
  );
}

function Authority({ mint }: { mint: Mint }) {
  const hookHeld = mint.hook !== "none" && !mint.hookRevoked;
  const cells = [
    ["Mint authority", "Program PDA", "No mint instruction in the binary."],
    ["Hook authority", hookHeld ? "Program PDA" : mint.hookRevoked ? "Cleared" : "None", hookHeld ? "seeds [hook-authority, mint]" : "Nothing left to retarget."],
    ["Permanent delegate", delegateLabel(mint), mint.delegate === "program" ? "seeds [permanent-delegate, mint]" : mint.delegate === "eoa" ? "A key. Any vault is a drain." : "Enforcement is off."],
    ["Upgrade authority", "None", "The program cannot grow a new instruction."],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line">
      {cells.map(([label, value, note]) => (
        <div key={label} className="bg-surface px-3 py-3">
          <dt className="font-mono text-xs uppercase tracking-wide text-muted">{label}</dt>
          <dd className={`mt-1 text-sm font-medium ${value === "EOA key" || value === "Cleared" ? "text-fault" : "text-fg"}`}>{value}</dd>
          <dd className="mt-1 text-xs text-muted">{note}</dd>
        </div>
      ))}
    </dl>
  );
}

function blurb(mint: Mint): string {
  if (mint.delegate === "eoa") {
    return "Permanent delegate is a keypair. Primal will not custody it. The Claw Book still settles wallet to wallet, and that key can seize any balance, including a foreign vault.";
  }
  if (mint.hookRevoked) {
    return "The hook was stripped the way a DBC migration does it. Every venue can list the mint now. The rule that used to run on transfer is gone, because it lived on the mint.";
  }
  if (mint.hook === "royalty") {
    return "Royalty hook. Token-2022 does not let a hook edit the amount — the hook demands a SOL side-payment instead. Hook authority is the program, and there is no instruction that can change that.";
  }
  if (mint.hook === "allowlist") {
    return "The hook rejects receivers that are not on its list. Permanent delegate is the same program, so a recorded breach can be enforced, and a pool vault cannot.";
  }
  if (mint.hook === "antibot") {
    return `The first ${mint.antibotWindow} transfers pay ${bps(mint.antibotHighBps)} in SOL to the program coffer. After that, ${bps(mint.antibotLowBps)}. Count so far: ${mint.tradeCount}.`;
  }
  return "No hook. The transfer-fee extension withholds a cut inside Token-2022. Raydium CPMM already handles this. It is not the missing piece.";
}

function Quote({ mint, side, result }: { mint: Mint; side: Side; result: Result }) {
  return (
    <div className={`mt-3 rounded-lg border px-3 py-3 ${result.ok ? "border-line bg-bg" : "border-fault bg-bg"}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-xs uppercase tracking-wide text-muted">Settlement</p>
        <p className={`font-mono text-xs ${result.ok ? "text-copper" : "text-fault"}`}>{result.ok ? "READY" : result.code}</p>
      </div>
      <p className="mt-1 text-sm">{result.summary}</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 font-mono text-sm tabular-nums">
        <div>
          <dt className="text-xs text-muted">{side === "buy" ? "You pay" : "You receive"}</dt>
          <dd>{formatSol(result.youSolDelta)} SOL</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{mint.symbol}</dt>
          <dd>{formatToken(result.youTokenDelta)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Policy({ mint }: { mint: Mint }) {
  const chain = usePrimal((state) => state.chain);
  const enforceAmount = usePrimal((state) => state.enforceAmount);
  const enforceReason = usePrimal((state) => state.enforceReason);
  const enforceTarget = usePrimal((state) => state.enforceTarget);
  const setEnforceAmount = usePrimal((state) => state.setEnforceAmount);
  const setEnforceReason = usePrimal((state) => state.setEnforceReason);
  const setEnforceTarget = usePrimal((state) => state.setEnforceTarget);
  const runEnforce = usePrimal((state) => state.runEnforce);
  const toggleBreach = usePrimal((state) => state.toggleBreach);
  const toggleAllowlist = usePrimal((state) => state.toggleAllowlist);
  const listed = mint.allowlist.includes("you");
  const breached = mint.breach.includes("you");
  const targets: Array<{ id: EnforceTarget; label: string }> = [
    { id: "you", label: "Your wallet" },
    { id: "pool", label: "Pool vault" },
    { id: "vault", label: "Foreign vault" },
  ];

  return (
    <section className="mt-4 rounded-xl border border-line bg-surface p-3">
      <h2 className="text-base font-semibold">Permanent delegate</h2>
      <p className="mt-1 text-sm text-muted">
        {mint.delegate === "program"
          ? "The PDA can sign primal_enforce only. A breach must already be recorded, the source cannot be a vault, and discretion is not in the binary."
          : mint.delegate === "eoa"
            ? "This key signs any Transfer. No breach, no exemption, no program. That is the mint every custodial pool refuses."
            : "This mint has no delegate. A hook still cannot pull tokens by itself. Try enforce — it has nothing to sign with."}
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        {mint.hook === "allowlist" && (
          <button type="button" className={ghost} onClick={toggleAllowlist}>
            {listed ? "Remove yourself from the allowlist" : "Put yourself back on the allowlist"}
          </button>
        )}
        {mint.delegate === "program" && (
          <button type="button" className={ghost} onClick={toggleBreach}>
            {breached ? "Clear the recorded breach" : "Record a policy breach"}
          </button>
        )}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <label className="block text-xs text-muted">
          Amount
          <input className={`${field} mt-1 font-mono tabular-nums`} inputMode="decimal" value={enforceAmount} onChange={(event) => setEnforceAmount(event.target.value)} />
        </label>
        <label className="block text-xs text-muted">
          Reason
          <select className={`${field} mt-1`} value={enforceReason} onChange={(event) => setEnforceReason(event.target.value as "breach" | "discretion")}>
            <option value="breach">Recorded breach</option>
            <option value="discretion">Discretion</option>
          </select>
        </label>
        <label className="block text-xs text-muted">
          Source
          <select className={`${field} mt-1`} value={enforceTarget} onChange={(event) => setEnforceTarget(event.target.value as EnforceTarget)}>
            {targets.map((target) => (
              <option key={target.id} value={target.id}>{target.label}</option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" id="enforce" className={`${primary} mt-3`} onClick={runEnforce}>
        {mint.delegate === "eoa" ? "Seize with the key" : "Run primal_enforce"}
      </button>
      <p className="mt-2 font-mono text-xs tabular-nums text-muted">
        Foreign vault {formatToken(chain.tokens[mint.id].vault)} · Pool {chain.pools[mint.id] ? formatToken(chain.pools[mint.id].token) : "—"} · Coffer {formatSol(chain.sol.treasury)} SOL
      </p>
    </section>
  );
}

function Trace({ title, result }: { title: string; result: Result }) {
  return (
    <section id="trace" aria-live="polite" className="order-3 min-w-0 rounded-xl border border-line bg-surface p-3 lg:col-start-3 lg:row-span-2 lg:row-start-1">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-mono text-xs uppercase tracking-wide text-muted">{title}</h2>
        <span className={`font-mono text-xs ${result.ok ? "text-copper" : "text-fault"}`}>{result.code}</span>
      </div>
      <p className="mt-2 text-sm">{result.summary}</p>
      <ol className="mt-3 flex flex-col gap-3">
        {result.steps.map((step, index) => (
          <li key={`${step.title}-${index}`} className="border-t border-line pt-3">
            <p className={`text-sm font-medium ${step.status === "fail" ? "text-fault" : "text-fg"}`}>{step.title}</p>
            <p className="text-sm text-pretty text-muted">{step.detail}</p>
          </li>
        ))}
      </ol>
      {result.accounts.length > 0 && (
        <div className="mt-4">
          <p className="font-mono text-xs uppercase tracking-wide text-muted">Accounts</p>
          <ul className="mt-2 flex flex-col gap-2">
            {result.accounts.map((account) => (
              <li key={account.name} className="flex items-start justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="block">{account.name}</span>
                  <span className="block text-xs text-muted">{account.note}</span>
                </span>
                <span className={`shrink-0 font-mono text-xs ${account.present ? "text-copper" : "text-fault"}`}>
                  {account.present ? "passed" : "missing"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Balances({ mint }: { mint: Mint }) {
  const chain = usePrimal((state) => state.chain);
  const pool = chain.pools[mint.id];
  return (
    <section className="order-4 min-w-0 rounded-xl border border-line bg-surface p-3 lg:col-start-1 lg:row-start-2">
      <h2 className="font-mono text-xs uppercase tracking-wide text-muted">Balances · {mint.symbol}</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {WALLETS.filter((wallet) => wallet !== "vault").map((wallet) => (
          <li key={wallet} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-muted">{WALLET_LABEL[wallet]}</span>
            <span className="text-right font-mono text-xs tabular-nums">
              {formatToken(chain.tokens[mint.id][wallet])}
              <span className="block text-muted">{formatSol(chain.sol[wallet])} SOL</span>
            </span>
          </li>
        ))}
        <li className="flex items-baseline justify-between gap-3 border-t border-line pt-2 text-sm">
          <span className="text-muted">Pool vault</span>
          <span className="text-right font-mono text-xs tabular-nums">
            {pool ? formatToken(pool.token) : "—"}
            <span className="block text-muted">{pool ? `${formatSol(pool.sol)} SOL` : "not opened"}</span>
          </span>
        </li>
      </ul>
    </section>
  );
}

function Venues() {
  const chain = usePrimal((state) => state.chain);
  const mintId = usePrimal((state) => state.mintId);
  const mint = chain.mints.find((item) => item.id === mintId) ?? chain.mints[0];
  const showRefuseStrip = usePrimal((state) => state.showRefuseStrip);
  const runDbcStrip = usePrimal((state) => state.runDbcStrip);
  const fillCurve = usePrimal((state) => state.fillCurve);
  const progress = dbcProgress(mint);
  const ready = curveReady(mint);

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-line bg-surface p-4">
        <h2 className="text-lg font-semibold">Two different refusals</h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <p className="text-sm text-pretty text-muted">
            A transfer hook dies on the venues that exist because their swap accounts never include the hook program, and because the one venue that does — Meteora DBC — revokes the hook at graduation. Revoking is an instruction. Primal does not have it. The program holds hook authority and the upgrade authority is none.
          </p>
          <p className="text-sm text-pretty text-muted">
            A permanent delegate is refused because a key with that authority can empty any vault. Putting the same authority on an immutable program, with a single enforce instruction that rejects vaults, is what makes custody possible. Holding the authority is the point. Burning it means you can no longer enforce anything.
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-4">
        <h2 className="text-base font-semibold">On {mint.symbol}</h2>
        <p className="mt-1 text-sm text-muted">
          Curve volume for a DBC-style launch is {ready ? "at the migration threshold." : "still filling."} Primal ignores that threshold.
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-bg" aria-hidden="true">
          <div className="h-full bg-copper" style={{ width: `${progress / 100}%` }} />
        </div>
        <p className="mt-2 font-mono text-xs tabular-nums text-muted">{(progress / 100).toFixed(0)}% of 2 SOL</p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button type="button" id="refuse-strip" className={ghost} onClick={showRefuseStrip}>
            Ask Primal to revoke the hook
          </button>
          <button type="button" className={ghost} onClick={fillCurve}>
            Fill the curve
          </button>
          <button
            type="button"
            id="dbc-strip"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-fault bg-bg px-3 text-sm text-fault"
            onClick={runDbcStrip}
            disabled={!hookLive(mint)}
          >
            Migrate the DBC way
          </button>
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        {VENUES.map((venue) => (
          <article key={venue.id} className="rounded-xl border border-line bg-surface p-4">
            <h3 className="text-base font-semibold">{venue.name}</h3>
            <p className="mt-2 text-sm text-pretty text-muted">{venue.line}</p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted">Hook</dt>
                <dd className="mt-1 text-fg">{venue.hook}</dd>
              </div>
              <div>
                <dt className="text-muted">Delegate</dt>
                <dd className="mt-1 text-fg">{venue.delegate}</dd>
              </div>
              <div>
                <dt className="text-muted">Fee ext.</dt>
                <dd className="mt-1 text-fg">{venue.fee}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </div>
  );
}

function Forge() {
  const issue = usePrimal((state) => state.issue);
  const [symbol, setSymbol] = useState("SIREN");
  const [name, setName] = useState("Antibot hook");
  const [hook, setHook] = useState<ForgeSpec["hook"]>("antibot");
  const [royaltyBps, setRoyaltyBps] = useState(250);
  const [transferFeeBps, setTransferFeeBps] = useState(0);
  const [delegate, setDelegate] = useState<ForgeSpec["delegate"]>("program");
  const [antibotHighBps, setAntibotHighBps] = useState(800);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="mx-auto flex max-w-xl flex-col gap-3 rounded-xl border border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const message = issue({ symbol, name, hook, royaltyBps, transferFeeBps, delegate, antibotHighBps });
        setError(message);
      }}
    >
      <h2 className="text-lg font-semibold">Issue through the program</h2>
      <p className="text-sm text-muted">
        Hook authority and, if you choose it, permanent delegate are assigned to Primal PDAs. The program is already immutable. There is no later transaction that can move them.
      </p>
      <label className="text-xs text-muted">
        Symbol
        <input className={`${field} mt-1 font-mono uppercase`} value={symbol} onChange={(event) => setSymbol(event.target.value)} />
      </label>
      <label className="text-xs text-muted">
        Name
        <input className={`${field} mt-1`} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="text-xs text-muted">
        Transfer hook
        <select className={`${field} mt-1`} value={hook} onChange={(event) => setHook(event.target.value as ForgeSpec["hook"])}>
          <option value="royalty">Royalty side-payment</option>
          <option value="allowlist">Allowlist</option>
          <option value="antibot">Antibot surcharge</option>
          <option value="none">None</option>
        </select>
      </label>
      {hook === "royalty" && (
        <label className="text-xs text-muted">
          Royalty, basis points
          <input className={`${field} mt-1 font-mono`} inputMode="numeric" value={royaltyBps} onChange={(event) => setRoyaltyBps(Number(event.target.value))} />
        </label>
      )}
      {hook === "antibot" && (
        <label className="text-xs text-muted">
          Opening surcharge, basis points
          <input className={`${field} mt-1 font-mono`} inputMode="numeric" value={antibotHighBps} onChange={(event) => setAntibotHighBps(Number(event.target.value))} />
        </label>
      )}
      <label className="text-xs text-muted">
        Transfer-fee extension, basis points
        <input className={`${field} mt-1 font-mono`} inputMode="numeric" value={transferFeeBps} onChange={(event) => setTransferFeeBps(Number(event.target.value))} />
      </label>
      <label className="text-xs text-muted">
        Permanent delegate
        <select className={`${field} mt-1`} value={delegate} onChange={(event) => setDelegate(event.target.value as ForgeSpec["delegate"])}>
          <option value="program">Program PDA — poolable</option>
          <option value="none">None</option>
          <option value="eoa">EOA key — pools must refuse</option>
        </select>
      </label>
      {delegate === "eoa" && (
        <p className="text-sm text-fault">An EOA delegate makes every vault drainable. Primal will only list that mint on the book.</p>
      )}
      {error && <p className="text-sm text-fault">{error}</p>}
      <button type="submit" className={primary}>Issue mint</button>
    </form>
  );
}
