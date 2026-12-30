# PRIMAL

Token-2022 is the best thing that happened to Solana, and it still dies on a swap.

A transfer hook works on DBC, then graduation strips it so a normal AMM will list the mint. Permanent delegate doesn't work anywhere. That's the right call when the delegate is a key. The key can move tokens out of any account, including a pool vault, and the owner never signs.

I don't think a proof fixes that. You can prove what you meant and still hold the key that empties the pool.

Primal keeps the hook on the swap. The instruction passes the hook program and the extra accounts, and nothing in the program can revoke the hook later. The permanent delegate is the program, not a wallet. There's no upgrade authority. Enforce only runs for a breach already recorded, and it will not sign for a vault.

This is a demo of that. It is not on mainnet. No wallet, no real tokens.

ROYAL on Primal Hook AMM shows the hook accounts and the royalty. The same buy on Raydium, Orca, Meteora, or Jupiter fails.

GATE is the program as delegate. The pool takes it. `primal_enforce` will not touch the vault.

KEY is a normal key as delegate. The pool refuses it. The book still trades it wallet to wallet. Seize the vault with that key and it works. That's the drain everyone is refusing.

FEE is a transfer fee. Primal will run one next to a hook. DBC won't.

On Venues, migrate the DBC way and the hook is gone. Primal has no instruction for that.

Rules are in `src/lib/primal/engine.ts`. Venues are in `src/lib/primal/venues.ts`.

```bash
npm install
npm run dev
```

`npm run build` rewrites `index.html`.
