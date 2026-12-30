import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  enforce,
  fastForwardCurve,
  forge,
  recordBreach,
  refuseStrip,
  setAllowlisted,
  settle,
  stripHookDbc,
  type ForgeSpec,
} from "./engine";
import { initialChain } from "./seed";
import type { Chain, EnforceReason, EnforceTarget, Result, Side, Tab, VenueId } from "./types";

export interface Last {
  title: string;
  mintId: string;
  result: Result;
}

interface PrimalState {
  chain: Chain;
  tab: Tab;
  mintId: string;
  venue: VenueId;
  side: Side;
  amount: string;
  enforceAmount: string;
  enforceReason: EnforceReason;
  enforceTarget: EnforceTarget;
  last: Last | null;
  setTab: (tab: Tab) => void;
  selectMint: (mintId: string) => void;
  setVenue: (venue: VenueId) => void;
  setSide: (side: Side) => void;
  setAmount: (amount: string) => void;
  setEnforceAmount: (amount: string) => void;
  setEnforceReason: (reason: EnforceReason) => void;
  setEnforceTarget: (target: EnforceTarget) => void;
  execute: () => void;
  runEnforce: () => void;
  toggleBreach: () => void;
  toggleAllowlist: () => void;
  showRefuseStrip: () => void;
  runDbcStrip: () => void;
  fillCurve: () => void;
  issue: (spec: ForgeSpec) => string | null;
  reset: () => void;
}

function sane(chain: Chain | undefined): chain is Chain {
  return Boolean(
    chain &&
      Array.isArray(chain.mints) &&
      chain.mints.length > 0 &&
      chain.tokens &&
      chain.sol &&
      chain.mints.every((mint) => mint.delegate && chain.tokens[mint.id]),
  );
}

const fresh = () => ({
  chain: initialChain(),
  tab: "trade" as Tab,
  mintId: "royal",
  venue: "primal-amm" as VenueId,
  side: "buy" as Side,
  amount: "0.5",
  enforceAmount: "1000",
  enforceReason: "breach" as EnforceReason,
  enforceTarget: "you" as EnforceTarget,
  last: null as Last | null,
});

export const usePrimal = create<PrimalState>()(
  persist(
    (set, get) => ({
      ...fresh(),
      setTab: (tab) => set({ tab }),
      selectMint: (mintId) => {
        const mint = get().chain.mints.find((item) => item.id === mintId);
        set({
          mintId,
          venue: mint?.delegate === "eoa" ? "primal-book" : "primal-amm",
          enforceTarget: mint?.delegate === "eoa" ? "vault" : "you",
          last: null,
        });
      },
      setVenue: (venue) => set({ venue, last: null }),
      setSide: (side) => set({ side, last: null }),
      setAmount: (amount) => set({ amount, last: null }),
      setEnforceAmount: (enforceAmount) => set({ enforceAmount }),
      setEnforceReason: (enforceReason) => set({ enforceReason }),
      setEnforceTarget: (enforceTarget) => set({ enforceTarget }),
      execute: () => {
        const state = get();
        const decimals = state.side === "buy" ? 9 : 6;
        const outcome = settle(state.chain, {
          mintId: state.mintId,
          venue: state.venue,
          side: state.side,
          amount: parseUnits(state.amount, decimals) ?? "0",
        });
        set({
          chain: outcome.chain ?? state.chain,
          last: {
            title: `${state.side === "buy" ? "Buy" : "Sell"} · ${state.venue}`,
            mintId: state.mintId,
            result: outcome.result,
          },
        });
      },
      runEnforce: () => {
        const state = get();
        const outcome = enforce(
          state.chain,
          state.mintId,
          state.enforceTarget,
          state.enforceReason,
          parseUnits(state.enforceAmount, 6) ?? "0",
        );
        set({
          chain: outcome.chain ?? state.chain,
          last: { title: "Enforce", mintId: state.mintId, result: outcome.result },
        });
      },
      toggleBreach: () => {
        const state = get();
        const mint = state.chain.mints.find((item) => item.id === state.mintId);
        if (!mint) return;
        set({ chain: recordBreach(state.chain, state.mintId, !mint.breach.includes("you")) });
      },
      toggleAllowlist: () => {
        const state = get();
        const mint = state.chain.mints.find((item) => item.id === state.mintId);
        if (!mint) return;
        set({ chain: setAllowlisted(state.chain, state.mintId, !mint.allowlist.includes("you")) });
      },
      showRefuseStrip: () => set({ last: { title: "SetTransferHook", mintId: get().mintId, result: refuseStrip() } }),
      runDbcStrip: () => {
        const state = get();
        const outcome = stripHookDbc(state.chain, state.mintId);
        set({
          chain: outcome.chain ?? state.chain,
          last: { title: "DBC migrate", mintId: state.mintId, result: outcome.result },
          tab: "trade",
        });
      },
      fillCurve: () => set({ chain: fastForwardCurve(get().chain, get().mintId) }),
      issue: (spec) => {
        const outcome = forge(get().chain, spec);
        if ("error" in outcome) return outcome.error;
        set({
          chain: outcome.chain,
          mintId: outcome.id,
          tab: "trade",
          venue: spec.delegate === "eoa" ? "primal-book" : "primal-amm",
        });
        return null;
      },
      reset: () => set(fresh()),
    }),
    {
      name: "primal-v3",
      skipHydration: true,
      partialize: (state) => ({
        chain: state.chain,
        tab: state.tab,
        mintId: state.mintId,
        venue: state.venue,
        side: state.side,
        amount: state.amount,
        enforceAmount: state.enforceAmount,
        enforceReason: state.enforceReason,
        enforceTarget: state.enforceTarget,
        last: state.last,
      }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<PrimalState> | undefined;
        if (!saved || !sane(saved.chain)) return current;
        return { ...current, ...saved };
      },
    },
  ),
);

function parseUnits(input: string, decimals: number): string | null {
  const s = input.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) return null;
  const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
  return (BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || "0")).toString();
}
