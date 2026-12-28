// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title SAND issuance entry points
/// @author The Sandbox
/// @notice Each entry point accepts calls from exactly one dedicated contract.
interface ISandMint {
    /// @notice Replace legacy SAND burned in this transaction.
    /// @param holder Account whose legacy tokens were burned.
    /// @param amount Amount in 18-decimal base units.
    /// @return True on successful delivery.
    function mintForMigration(address holder, uint256 amount) external returns (bool);

    /// @notice Issue approved funding to the configured programme wallet.
    /// @param amount Amount in 18-decimal base units.
    /// @return True on successful delivery.
    function mintForProgramme(uint256 amount) external returns (bool);
}
