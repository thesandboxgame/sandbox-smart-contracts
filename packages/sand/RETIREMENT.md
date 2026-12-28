# Legacy Ethereum SAND retirement review

**Draft for independent audit. No production changes authorized.** The aim is to remove privileged control over unmigrated Ethereum balances while preserving normal transfers, approved burns and outstanding exits. The 2019 contract remains deployed. This work has its own review, evidence and sign-off, separate from the [new token and migration](README.md).

## Scope and evidence

Review [legacy SAND](https://etherscan.io/address/0x3845badAde8e6dFF049820680d1F14bD3903a5d0) on chain 1. Confirm its deployed runtime against [Sand.json](../core/deployments/mainnet/Sand.json). The [inventory](INVENTORY.md) is a starting sample, including 22 SAND super operators. The native meta-transaction processor held both roles. The sample alone cannot prove completeness.

Use the source text embedded in the deployment artifact's `solidityMetadata.sources` for the audit. The current checkout changes the order of two base classes in Sand.sol, adds an unused modifier in Admin.sol and changes import paths in two ERC-20 files. The links below are navigation aids. The tests use the artifact's original bytecode.

| Authority | Source and evidence required | What survives a change |
|---|---|---|
| Token administrator | [Admin](../core/src/solc_0.5/contracts_common/BaseWithStorage/Admin.sol), `getAdmin()`, `AdminChanged` | Changing the administrator preserves existing super operators. A retained admin can grant again. |
| Super operators | [SuperOperators](../core/src/solc_0.5/contracts_common/BaseWithStorage/SuperOperators.sol), `SuperOperator`, `isSuperOperator` | Revocation removes the [privileged allowance bypass](../core/src/solc_0.5/Sand/erc20/ERC20BaseToken.sol). Existing allowances remain. |
| Execution administrator | [Execute extension](../core/src/solc_0.5/Sand/erc20/ERC20ExecuteExtension.sol), `getExecutionAdmin()`, `ExecutionAdminAdminChanged` | This is an independent authority. Replacing it leaves execution operators in place. |
| Execution operators | Same extension, `ExecutionOperator`, `isExecutionOperator` | Revoking execution alone leaves any super-operator grant intact. Verify every privileged entry point. |

Holder approvals and the legacy token's callback functions remain available after role retirement. Include outstanding allowances created through delegated operations in the review. Reconstruct candidate holder and spender pairs from approvals, delegated operations and known integrations. Read `allowance(owner, spender)` at the pinned block and again after revocation. Allowance consumption can occur without a matching Approval event. Publish revocation guidance for holders. Never request blanket approvals for migration.

## Prevent old automation from restoring permissions

The [historical cleanup script](../core/scripts/transact/connected_disable_unused_super_operators.ts) follows a [keep list](../core/data/sand_super_operators_to_keep.json) retaining AssetSignedAuction, DefaultMinter/CommonMinter and SandboxMinter/CatalystMinter. It does not retire execution operators. The [minter setup](../core/deploy/06_asset/05_deploy_default_minter.ts) and [auction setup](../core/deploy/06_asset/09_setup_asset_signed_auction.ts) can request grants again. The [admin setup](../core/deploy/01_sand/03_set_sand_admin.ts) can request a change of administrator.

Before signing a retirement batch, review all production jobs, deploy tags, queued Safe transactions, signing scripts and credentials for these paths. Disable or explicitly gate conflicting production actions. Dry-run the retained workflows against the proposed post-state on a fork. Require an empty diff for SAND grants and admins. Record rejected, superseded and pending proposals. This package leaves the historical workflows unchanged.

## Review sequence

1. **Establish the baseline.** Record chain ID, finalized block number and hash, code hash and both current admins. Reconstruct each operator set from deployment through the snapshot using all four event types in block, transaction and log order. Check every observed candidate against both role getters, including revoked addresses, temporary grants and addresses absent from this repo. Reconcile with a second provider. The two roles may share a wallet. Verify each authorization separately and inspect current signers, thresholds, enabled modules and pending transactions for every wallet.
2. **Map dependencies.** Assign an owner to each grant. Identify obligations, integrations and alternatives using ordinary approvals. Rehearse open claims, delegated transactions, custody, liquidity, Polygon exits, LP and direct staking withdrawals from [the impact analysis](IMPACT.md). Preserve LAND and tunnel permissions. Review Polygon SAND and remote bridges separately. Verify custody and obtain explicit acceptance of the [immutable Polygon authority](INVENTORY.md) for the full lifetime of delayed exits. Ethereum retirement cannot remove it. Confirm [campaign root accounting](IMPACT.md) and reconcile the bridge collateral difference before activation. No bridge collateral may be migrated while its user claims remain outstanding.
3. **Choose the end state for each admin.** Document whether grants can be restored under governed custody or whether the power to grant must be permanently removed. Retaining a multisig leaves restoration possible. Any irreversible approach needs separate authorization, proof that no grants or dependent services were missed, and auditor review. Losing admin access with a grant still active could leave it permanent.
4. **Rehearse on an isolated fork.** Pin the baseline and replay proposed actions from each actual authority through its wallet. Test partial completion in either order, stale transactions, cancellation and differences between simulated and intended events. Verify no balance, supply or allowance change from role changes. Archive receipts, traces and state diffs. The local suite below covers contract semantics only.
5. **Independent review before any migration.** Auditors review the complete inventory, dependency sign-offs, transaction simulations, authority end state, sequencing and residual risks. Include any early exchange or company migrations. Recheck grants and control changes through the latest finalized block immediately before execution. Stop on any drift, signer discrepancy, unexplained allowance, failed exit or unreviewed privilege.
6. **Production is a separate decision.** Once authorized, check each approved change against the rehearsal before proceeding. Reconcile both sets of grants before finalizing any irreversible admin decision. Independently verify the final state and intended exit paths before opening swaps. If only one authority completes its actions, keep migration closed and reassess. No automatic rollback or blanket restoration.
7. **Monitor after cutover.** Alert on all four event types, unexpected supply changes, stalled withdrawals and migration discrepancies. Assign incident owners for both legacy authorities and the migrator. Escalate new grants immediately. A completed burn has no recovery mechanism in legacy SAND.

## Test evidence

Run `yarn workspace @sandbox-smart-contracts/sand test` from the repository root after installing the locked dependencies. [The suite](test/LegacySandRetirement.test.js) deploys the recorded creation bytecode with synthetic accounts on Hardhat's in-memory network, checks the runtime, and uses no live keys or RPC endpoint. [Additional exit tests](test/LegacyExits.test.js) cover shared administration, delegated allowance persistence, a subsequent holder swap, contract-wallet batching, supply reconciliation, the Polygon immutable operator and Ethereum giveaway claims. They use synthetic accounts and campaign data.

| Local checks | Additional evidence required before release |
|---|---|
| Independent admins, dual grants, handover and re-grant behaviour | Historical event replay, real wallet simulations, final authority decision and post-state checks |
| Privileged methods rejected after revocation, balances and supply preserved | Exercise every execution variant on a pinned fork and review actual integrated callers |
| Existing holder allowance survives, holder can revoke it | Reconcile delegated approvals, active orders and residual holder risk |
| Ordinary transfer and exact approved burn work after retirement | Confirm the [locally tested rollback](test/Sand.test.js) against the final deployment on a pinned fork, including long-delayed bridge exits and custody flows |

Record the commit, tool versions, block hashes, test output, reviewed transaction identifiers, findings and explicit approvals in the audit package. A passing local test is insufficient to declare the live permissions retired.
