// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ISandMint} from "./interfaces/ISandMint.sol";

/// @title Independent operational controls for migration and issuance
/// @author The Sandbox
/// @notice Each instance starts closed. Neither role can freeze ERC-20 transfers.
abstract contract SandOperations is Pausable {
    /// @notice Target token proxy, fixed to the creator of this instance.
    ISandMint public immutable SAND;
    /// @notice Multisig responsible for activating and operating this instance.
    address public immutable OPERATOR;
    /// @notice Separate emergency wallet with stop and cancellation rights only.
    address public immutable GUARDIAN;

    /// @notice The operator and guardian must be distinct nonzero addresses.
    error InvalidRoles();
    /// @notice The caller lacks the required operational permission.
    error Unauthorized();
    /// @notice The requested amount is zero.
    error ZeroAmount();
    /// @notice The token did not confirm delivery.
    error MintFailed();

    /// @notice Restrict an operation to the operational multisig.
    modifier onlyOperator() {
        if (msg.sender != OPERATOR) revert Unauthorized();
        _;
    }

    /// @notice Permit either the operator or the emergency guardian to intervene.
    modifier onlyOperatorOrGuardian() {
        if (msg.sender != OPERATOR && msg.sender != GUARDIAN) revert Unauthorized();
        _;
    }

    /// @notice Bind this instance to the proxy during its initialization and close it.
    /// @param operator_ Operational multisig.
    /// @param guardian_ Emergency wallet.
    constructor(address operator_, address guardian_) {
        if (operator_ == address(0) || guardian_ == address(0) || operator_ == guardian_) revert InvalidRoles();
        SAND = ISandMint(msg.sender);
        OPERATOR = operator_;
        GUARDIAN = guardian_;
        _pause();
    }

    /// @notice Stop this instance immediately. Only the operator can reopen it.
    function pause() external onlyOperatorOrGuardian {
        _pause();
    }

    /// @notice Open or reopen this instance. Existing time windows do not move.
    function unpause() external onlyOperator {
        _unpause();
    }
}
