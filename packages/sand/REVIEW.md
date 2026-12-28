# Ethereum SAND internal review · 28 December 2026

**Keep migration and issuance closed pending sign-off.** The internal static review covered the provisional design in three areas. It identified no critical or high-severity defect in the new Solidity logic. Three legacy integration findings require action before production. External audit and production rehearsals remain outstanding.

## Findings and fixes

The review covered the initial draft based on `cef77fc29`. The fixes below passed local verification and still need independent review.

| Scope | Findings | Disposition |
|---|---|---|
| Token and proxy | Invalid operational addresses, missing storage comparison and incomplete upgrade, permit and governance tests | [Sand](contracts/Sand.sol) rejects both token addresses and both mint authorities as operational or recipient wallets. [Upgrade checks](scripts/check-upgrades.js) include inherited storage and fixed governance artifact hashes. [Tests](test/Sand.test.js) exercise role separation, timelock cancellation, an appended field, outstanding permits and replay rejection. [Negative layout tests](test/Storage.test.js) reject incompatible changes. |
| Migration and retirement | Legacy identity, residual approvals, Polygon control, claim accounting, automation and verification scope | [Migrator](contracts/SandMigrator.sol) pins the original Ethereum runtime hash. [Exit tests](test/LegacyExits.test.js) cover both supply identities, a contract wallet, delegated approvals, Polygon withdrawal and a giveaway with distinct claim leaf and root. [Verifier](scripts/verify-land.mjs) checks additional wiring and legacy runtimes at pinned heights. See open work below. |
| Issuance and controls | Wallet collisions, pending requests through pauses, cumulative issuance after reductions and final-window boundaries | Shared initializer fix above. [Controller tests](test/SandMintController.test.js) cover immediate execution after reopening, expiry during a pause, cancellation, cumulative limits, the last eligible second and a seeded sequence compared with a separate ledger. [Runbook](README.md) explains the operator's power to reopen and permanently lower limits. |

## Three priority findings before activation

1. **Polygon SAND retains an immutable operator.** The [inventory](INVENTORY.md) now records its address and the mutable controls. The operator can perform delegated transfers, approvals and burns even with a false mapped role. Confirm custody and monitoring, review the historical LAND admin overlap and obtain a risk decision covering delayed exits. Preserve LAND bridge permissions.
2. **Ethereum giveaway accounting depends on campaign roots.** The [impact analysis](IMPACT.md) now uses the deployed ABI and archived source. The local test verifies the distinction. Reconcile each live campaign, beneficiary, expiry and outstanding liability before treating any funds as available.
3. **Historical automation can retain or request old privileges.** The [retirement plan](RETIREMENT.md) identifies conflicting scripts. Isolate jobs, inspect pending proposals and prove a clean post-retirement dry run. No legacy automation or live permission was changed.

## Remaining decisions and evidence

- Reconstruct both legacy role histories and delegated allowances. Archive the full candidate set and results. Explain the roughly 106,457 SAND difference between the December 21 bridge snapshots using pending messages and releases. Reconcile remote liabilities, staking and delayed exits. The sample inventory cannot establish solvency.
- Rehearse on pinned forks using real wallet configurations. Verify chain 1, canonical legacy address, deployment bytecode, signer independence, thresholds, role bindings and pause flags. Identical bytecode can exist at another address. The initializer cannot verify key custody or prevent every wallet overlap.
- Confirm the [provisional issuance terms](README.md) and governance. The draft allows up to 7.5M per equal period for 36 periods. It implements no percentage compounding. The guardian has no upgrade veto, the operator can reopen immediately, and proxy governance can replace the policy. Review these powers and the proposed 14-day initial delay before deployment.

## Verification after fixes

The initial review expanded the suite from 26 to 42 passing tests. A follow-up test brings the total to 43 and checks Polygon SAND’s immutable operator, live configuration snapshot and bridge endpoints offline. Formatting, lint, gas reporting, runtime size, compiled NatSpec and upgrade checks passed. Coverage reported 100% of statements, branches, functions and lines in the authored production Solidity, excluding mocks and dependencies. See [local commands](README.md). Local tests do not establish live exit availability.

The read-only check confirmed Ethereum LAND V4, Polygon LAND V3, both V2 tunnels and metadata registries against deployment records. [Verifier tests](test/VerifyLand.test.js) simulate implementation, code, peer, role and block changes. The live checks used the following blocks.

| Network | Height | Hash |
|---|---:|---|
| Ethereum | [26,731,932](https://etherscan.io/block/26731932) | `0xed6e28ca83e406b65a6f8eb617cc6386606059187e2b17caf6a39325a6c9aba3` |
| Polygon | [99,861,950](https://polygonscan.com/block/99861950) | `0x53cfe98491b808fd96cf58e8501a277f117ed30fe5bcd645ee789357d24c2190` |

Repeat from the repository root with archive-capable endpoints and compare the emitted hashes. Verify independently with a second provider before sign-off.

```sh
ETH_BLOCK=26731932 POLYGON_BLOCK=99861950 yarn workspace @sandbox-smart-contracts/sand verify:land
```
