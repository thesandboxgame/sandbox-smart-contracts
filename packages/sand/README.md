# Ethereum SAND

**Local implementation for review · 28 December 2026.** The token, 1:1 migrator and a provisional issuance controller run on an in-memory Hardhat network. No production deployment, migration, issuance or change of legacy permissions has taken place. The economic terms and governance configuration remain subject to approval and independent audit.

- [Three internal reviews, fixes and remaining launch risks](REVIEW.md)
- [Legacy Ethereum SAND retirement plan for independent audit](RETIREMENT.md)
- [LAND, Polygon exits and product dependencies](IMPACT.md)
- [On-chain inventory of balances and roles](INVENTORY.md)

## Run locally

Use Node 20 and the repository's Yarn version. From the repository root, install the locked dependencies once and run the workspace checks.

```sh
yarn install --immutable
yarn workspace @sandbox-smart-contracts/sand test
yarn workspace @sandbox-smart-contracts/sand coverage
yarn workspace @sandbox-smart-contracts/sand gas
yarn workspace @sandbox-smart-contracts/sand lint
yarn workspace @sandbox-smart-contracts/sand format
```

The test command compiles with Solidity 0.8.26, Cancun and 200 optimizer runs, runs the legacy and new suites, and [checks compiled NatSpec and runtime size](scripts/check-build.js). The resulting `cache/sand-review.json` contains compiler storage layouts, NatSpec and byte counts. [Upgrade checks](scripts/check-upgrades.js) compare compiler output with the [reviewed layout](storage/Sand.v1.json), including inherited OpenZeppelin namespaces. They also pin [creation and runtime template hashes](storage/governance.v1.json) for the precompiled 5.2.0 governance artifacts used by the fixture. Verify deployed runtime separately after resolving immutables. Review every baseline change against the last released version. Coverage excludes test doubles and external dependencies.

## What is fixed in this draft

| Component | Behaviour |
|---|---|
| [Sand](contracts/Sand.sol) | 18-decimal ERC-20 behind a transparent proxy. Zero starting supply. Holder-only burn, ordinary approvals and [ERC-2612 permit](https://eips.ethereum.org/EIPS/eip-2612). No transfer pause, legacy callbacks, super operators, general mint role or privileged execution. |
| [SandMigrator](contracts/SandMigrator.sol) | Irreversible 1:1 Ethereum exchange. No prefunded supply, sweep, allowlist or deadline. Only the holder can initiate and receive a swap. |
| [SandMintController](contracts/SandMintController.sol) | Provisional aggregate funding policy. Only this contract can issue programme funding. The token fixes the destination. |
| [SandOperations](contracts/SandOperations.sol) | Each of the two operations starts paused. The operator multisig can pause and reopen either one independently. A separate guardian can pause either one and cancel funding requests. Neither can freeze ERC-20 transfers. |
| Off-chain operations | Review creator awards, invoices, funding gaps and distribution splits outside the token. Reconcile completed Studio jobs, fees and refunds off-chain. A settlement wallet burns its own SAND. No automatic purchases, revenue oracle or payout engine. |

The new holder burn returns no value. Update integrations that decode the old `burn(uint256)` result as a boolean. Ordinary approvals remain available to contract wallets. Standard permit only sets an allowance and requires a compatible signature. It cannot authorize legacy migration or replace receivers that require a callback from the token.

## Migration and supply accounting

1. Confirm the [original Ethereum token](https://etherscan.io/address/0x3845badAde8e6dFF049820680d1F14bD3903a5d0#code) and the configured migrator. The legacy token reported 3B SAND at block 26,678,816. Refresh this baseline before activation.
2. The holder approves the migrator on the old token for the exact number of units to replace. The old token has no permit support. An unlimited approval persists after a swap. A direct transfer to the migrator cannot be redeemed or recovered.
3. The holder calls `swap(amount)`. The migrator calls legacy `burnFor(msg.sender, amount)` and then `mintForMigration` for exactly that account and amount. A failed delivery rolls back the burn, allowance consumption, logs and accounting.
4. Reconcile each `Migrated` event against the old burn and the new mint in the same receipt. Independent legacy burns create no claim. Polygon holders must finalize their legacy Ethereum withdrawal before swapping. Preserve both LAND deployments, their tunnel permissions, claims and withdrawals.

Every amount uses 18-decimal base units. Monitor the following equalities at a common block, using the old supply at initial activation as the baseline and tracking independent old burns since then. If any programme mint precedes public activation, include it in cumulative issuance.

```text
new totalSupply = totalMigrated + totalIssued − totalBurned
old totalSupply + new totalSupply = old baseline + totalIssued − totalBurned − independent old burns
```

Do not count bridged child tokens a second time. New-token burns include all holders. Attribute Studio burns separately by reconciling settlement accounts and transaction IDs.

## Provisional decisions awaiting confirmation

The controller implements the December 21 fixed-budget proposal. The earlier adjustable 0–10% compounding model is excluded from this build. Changing the policy before launch only requires revising the issuance component and its tests if the mint interface stays the same.

| Question | Current behaviour |
|---|---|
| What counts as a month? | 36 equal periods, each 2,628,000 seconds (30 days and 10 hours). The clock starts at the configured Unix timestamp, including when paused. Confirm whether finance needs calendar months or a different start trigger. |
| What is the maximum? | 7.5M SAND per period, 90M per aligned 365-day programme year and 270M over 1,095 days. These limits are independent of migration and burns. They do not impose a rolling 30-day or 365-day ceiling. No carry-over or automatic renewal. |
| How does notice work? | The operator schedules one amount at a time. Seven days later the same operator may execute using the request ID. The period containing the earliest execution time owns the request. Execution must happen before that period ends. A request can be scheduled in the preceding period. Check expected period and expiry before signing, then verify the mined `Scheduled` event. Inclusion time determines the actual window. |
| What happens after a pause? | A pause prevents scheduling and execution. Notice and expiry clocks continue. The operator can reopen immediately after a guardian pause and execute an eligible request. **Cancel explicitly** to withdraw the request during an incident. Either role can cancel while paused. Cancel an expired or oversized request before replacing it. Each replacement has a new ID and a fresh seven-day notice. |
| Can the ceiling change? | The operator can lower the per-period limit immediately and permanently for this controller, including to zero, even while paused. Execution rechecks the reduced limit. Previous mints remain outstanding. |
| Who receives funding? | One fixed programme wallet. The proposed 50/50 split and eligibility checks are off-chain. Neither wallet thresholds nor disclosure dates, exchange conversions or reserve sufficiency can be inferred from these contracts. |
| When can swaps open? | The operator opens migration separately. All holders gain access together. There is no private partner window. Review this before committing to early exchange conversions. |

## Governance and deployment review

The [local fixture](test/fixtures.js) deploys an OpenZeppelin 5.2.0 TransparentUpgradeableProxy and initializes it in its constructor. The implementation disables direct initialization. During initialization the proxy creates both dedicated mint authorities, which bind their token address to their creator. Read their addresses from the proxy. Use the ERC-1967 admin slot to identify ProxyAdmin. Do not assume a creation nonce.

The fixture gives ownership of ProxyAdmin to a self-administered TimelockController with a 14-day minimum delay and separate governance signer. The token itself does not require that deployment configuration. The [upgrade rehearsal](test/Sand.test.js) appends one storage field and checks state, permit nonces, outstanding signatures and replay rejection. Timelock governance can change its own delay and roles or transfer ProxyAdmin ownership. Monitor each of those actions as well as upgrades. **A future implementation can bypass either mint restriction.** The controller's rules bind this version. Any future upgrade needs independent review of privileges, storage, permit nonces and supply accounting.

Before production, confirm these items separately.

1. Approve the policy, operational wallets, emergency controls, multisig thresholds, timelock configuration, start date and notice requirements. The fixture uses synthetic signers and a sample start 90 days after local setup. Choose real dates from approved disclosures. The guardian has no upgrade cancellation role in this fixture.
2. Prepare and independently review deployment scripts in [deploy](../deploy) with unique deployment names. Verify chain ID, legacy address and runtime, proxy wiring, isolated multisigs, programme recipient, start and both pause flags. The migrator requires the original Ethereum runtime hash. A copy can have identical code, so independently confirm chain 1 and the canonical address. The initializer rejects either token and either mint authority as operator, guardian or recipient. Operator and guardian must differ. Recipient overlap with either remains technically possible and needs explicit review. Check all three against the implementation, ProxyAdmin, timelock and actual wallet owners and modules. The controller and migrator use immutable wallet addresses. Rotate signers inside the wallets.
3. Complete [retirement review](RETIREMENT.md) before the first swap. Rehearse on a pinned fork and testnet with actual wallet configurations, custodians, bridge exits, staking withdrawals, claims and LAND round trips. Verify there is no privileged legacy grant to the migrator.
4. Run independent audits, storage compatibility checks, static analysis and broader randomized tests. Resolve findings, verify deployed bytecode, rehearse pauses and monitor both ledgers. The local suite and [repo checklist](../../audit-best-practices.md) are starting evidence only.

## Recheck LAND

From the repository root with Node 20+ and the repository's Yarn version, run the read-only check below.

```sh
yarn workspace @sandbox-smart-contracts/sand verify:land
```

Alternatively run `node packages/sand/scripts/verify-land.mjs`. Public RPC defaults can be replaced via `ETH_RPC_URL` and `POLYGON_RPC_URL`. Optional `ETH_BLOCK` and `POLYGON_BLOCK` select historical heights with an archive-capable provider. The script emits block hashes and proxy mappings. It checks proxy and implementation bytecode, legacy SAND runtimes, registry and tunnel wiring, forwarders, pause state, selected role flags and the Polygon SAND controls documented in [the inventory](INVENTORY.md). A changed configuration requires review. It does not regenerate the wider inventory or exercise transfers.
