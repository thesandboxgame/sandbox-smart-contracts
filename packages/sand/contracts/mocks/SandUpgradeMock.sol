// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Sand} from "../Sand.sol";

/// @title Append-only implementation for local upgrade rehearsals
/// @author The Sandbox
/// @notice Provides an extra storage field for testing the proxy upgrade path.
contract SandUpgradeMock is Sand {
    /// @notice Test marker occupying the first slot following v1 storage.
    uint256 public marker;

    /// @notice Write a marker during the test upgrade.
    /// @param value Test value for the new field.
    function initializeV2(uint256 value) external reinitializer(2) {
        marker = value;
    }
}
