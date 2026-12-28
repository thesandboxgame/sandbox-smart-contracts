// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SandOperations} from "./SandOperations.sol";

/// @title Legacy Ethereum SAND burn interface
/// @author The Sandbox
/// @notice Subset of the original 2019 contract used for migration.
interface ILegacySand {
    /// @notice Burn the owner's approved SAND and reduce legacy supply.
    /// @param owner Holder authorizing the burn.
    /// @param amount Legacy base units to burn.
    /// @return True on successful burn.
    function burnFor(address owner, uint256 amount) external returns (bool);
}

/// @title One-way Ethereum SAND migration
/// @author The Sandbox
/// @notice Replaces approved legacy SAND one for one, without custody or a deadline.
contract SandMigrator is SandOperations, ReentrancyGuard {
    /// @notice Runtime hash of the verified mainnet Sand.json deployment, including metadata.
    bytes32 public constant LEGACY_CODE_HASH = 0x32b6f29745f8c21bf5bb8cd20e5d440095f94ef12b9aaa12efd8e65b381db7fa;

    /// @notice Original Ethereum SAND, which must never grant this contract operator privileges.
    ILegacySand public immutable LEGACY;

    /// @notice The legacy address does not match the recorded Ethereum runtime.
    error InvalidLegacyToken();
    /// @notice The original token did not confirm destruction.
    error BurnFailed();

    /// @notice Emitted after both legs of a swap succeed.
    /// @param holder Account that burned old SAND and received new SAND.
    /// @param amount Amount replaced in base units.
    event Migrated(address indexed holder, uint256 amount);

    /// @notice Create a closed migrator during token initialization.
    /// @param legacy_ Original Ethereum SAND contract, verified before activation.
    /// @param operator_ Multisig that opens migration.
    /// @param guardian_ Wallet authorized to stop migration.
    constructor(address legacy_, address operator_, address guardian_) SandOperations(operator_, guardian_) {
        if (legacy_.codehash != LEGACY_CODE_HASH) revert InvalidLegacyToken();
        LEGACY = ILegacySand(legacy_);
    }

    /// @notice Replace the caller's approved legacy tokens with the same number of new units.
    /// @dev The original token has 18 decimals and reverts on insufficient allowance.
    /// A failed mint reverts the entire burn, including any allowance consumption.
    /// @param amount Positive number of 18-decimal base units.
    function swap(uint256 amount) external whenNotPaused nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (!LEGACY.burnFor(msg.sender, amount)) revert BurnFailed();
        if (!SAND.mintForMigration(msg.sender, amount)) revert MintFailed();
        emit Migrated(msg.sender, amount);
    }
}
