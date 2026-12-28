// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {SandMigrator, ILegacySand} from "../SandMigrator.sol";

/// @title Local test double for the legacy burn call
/// @author The Sandbox
/// @notice Exercises the migrator's guard by attempting a nested swap.
contract LegacyCallbackMock is ILegacySand {
    /// @inheritdoc ILegacySand
    function burnFor(address, uint256 amount) external returns (bool) {
        SandMigrator(msg.sender).swap(amount);
        return true;
    }
}
