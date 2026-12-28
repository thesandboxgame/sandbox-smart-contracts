// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {SandOperations} from "./SandOperations.sol";

/// @title Time-limited SAND programme issuance
/// @author The Sandbox
/// @notice Announce an aggregate funding amount, then issue it within its designated period.
/// @dev Eligibility, reserves, invoices and recipient allocations are reconciled off-chain.
/// Twelve equal periods per 365 days enforce 90M per programme year and 270M over three years.
contract SandMintController is SandOperations {
    /// @notice Minimum public notice before each issuance.
    uint256 public constant NOTICE = 7 days;
    /// @notice Duration in seconds of one budget period.
    uint256 public constant PERIOD = 365 days / 12;
    /// @notice Number of consecutive periods with no automatic renewal.
    uint256 public constant PERIODS = 36;
    /// @notice Highest possible budget per period in 18-decimal SAND units.
    uint256 public constant MAX_LIMIT = 7_500_000 ether;

    /// @notice Inclusive programme opening time in Unix seconds.
    uint256 public immutable STARTS_AT;
    /// @notice Active per-period ceiling in base units. Reductions do not claw back prior mints.
    uint256 public limit = MAX_LIMIT;
    /// @notice Gross programme issuance by zero-based period, in base units.
    mapping(uint256 period => uint256 amount) public issued;
    /// @notice Most recently assigned request number. IDs are never reused.
    uint256 public lastId;

    /// @notice A single outstanding mint instruction.
    /// @param id Unique nonzero request number.
    /// @param amount Requested base units.
    /// @param readyAt Earliest execution timestamp in Unix seconds.
    struct Request {
        uint256 id;
        uint256 amount;
        uint256 readyAt;
    }

    /// @notice Outstanding instruction, with id zero when empty.
    Request public pending;

    /// @notice The first period cannot start in the past.
    error InvalidStart();
    /// @notice The earliest execution time falls outside the authorized programme.
    error OutsideProgramme();
    /// @notice Cancel or execute the previous instruction first.
    error RequestPending();
    /// @notice No outstanding instruction matches this ID.
    error UnknownRequest();
    /// @notice The notice period is still running.
    error TooEarly();
    /// @notice The designated budget period has ended.
    error RequestExpired();
    /// @notice The amount exceeds the remaining budget.
    error LimitExceeded();
    /// @notice The new limit must be strictly lower.
    error InvalidReduction();

    /// @notice Public notice of a proposed issuance.
    /// @param id Unique request number.
    /// @param period Zero-based execution period.
    /// @param amount Base units requested.
    /// @param readyAt Earliest execution timestamp in Unix seconds.
    event Scheduled(uint256 indexed id, uint256 indexed period, uint256 amount, uint256 readyAt);

    /// @notice The outstanding instruction has been withdrawn.
    /// @param id Cancelled request number.
    /// @param caller Operator or guardian cancelling the request.
    event Cancelled(uint256 indexed id, address indexed caller);

    /// @notice A programme mint completed.
    /// @param id Executed request number.
    /// @param period Zero-based execution period.
    /// @param amount Base units minted.
    event Issued(uint256 indexed id, uint256 indexed period, uint256 amount);

    /// @notice The current and future budget ceiling decreased.
    /// @param previous Previous limit in base units.
    /// @param current New limit in base units.
    event LimitReduced(uint256 previous, uint256 current);

    /// @notice Create a closed controller with a fixed programme window.
    /// @param operator_ Multisig authorized to request and execute funding.
    /// @param guardian_ Wallet authorized to pause or cancel.
    /// @param startsAt_ First eligible execution timestamp in Unix seconds.
    constructor(address operator_, address guardian_, uint256 startsAt_) SandOperations(operator_, guardian_) {
        if (startsAt_ < block.timestamp || startsAt_ > type(uint64).max) revert InvalidStart();
        STARTS_AT = startsAt_;
    }

    /// @notice Announce one mint against the period in which its notice ends.
    /// @dev A request cannot roll into another period. Cancel stale requests before rescheduling.
    /// @param amount Positive amount in base units, within the remaining budget.
    /// @return id Unique request number required for cancellation or execution.
    function schedule(uint256 amount) external onlyOperator whenNotPaused returns (uint256 id) {
        if (pending.id != 0) revert RequestPending();
        if (amount == 0) revert ZeroAmount();
        uint256 readyAt = block.timestamp + NOTICE;
        if (readyAt < STARTS_AT || readyAt >= STARTS_AT + PERIODS * PERIOD) revert OutsideProgramme();
        uint256 period = (readyAt - STARTS_AT) / PERIOD;
        if (amount > limit || issued[period] + amount > limit) revert LimitExceeded();
        id = ++lastId;
        pending = Request(id, amount, readyAt);
        emit Scheduled(id, period, amount, readyAt);
    }

    /// @notice Issue a previously announced amount to the fixed programme wallet.
    /// @dev Recheck the ceiling in case it was reduced during the notice period.
    /// @param id Expected request number, protecting against stale execution instructions.
    function execute(uint256 id) external onlyOperator whenNotPaused {
        Request memory request = pending;
        if (id == 0 || request.id != id) revert UnknownRequest();
        if (block.timestamp < request.readyAt) revert TooEarly();
        uint256 period = (request.readyAt - STARTS_AT) / PERIOD;
        if ((block.timestamp - STARTS_AT) / PERIOD != period) revert RequestExpired();
        uint256 updated = issued[period] + request.amount;
        if (updated > limit) revert LimitExceeded();
        delete pending;
        issued[period] = updated;
        if (!SAND.mintForProgramme(request.amount)) revert MintFailed();
        emit Issued(id, period, request.amount);
    }

    /// @notice Withdraw a request even while paused. A replacement needs new notice.
    /// @param id Expected outstanding request number.
    function cancel(uint256 id) external onlyOperatorOrGuardian {
        if (id == 0 || pending.id != id) revert UnknownRequest();
        delete pending;
        emit Cancelled(id, msg.sender);
    }

    /// @notice Permanently lower this controller's per-period limit, including to zero.
    /// @param newLimit New ceiling in base units. Existing issuance remains outstanding.
    function reduceLimit(uint256 newLimit) external onlyOperator {
        if (newLimit >= limit) revert InvalidReduction();
        emit LimitReduced(limit, newLimit);
        limit = newLimit;
    }
}
