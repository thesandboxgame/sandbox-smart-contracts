// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20PermitUpgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/extensions/ERC20PermitUpgradeable.sol";
import {ISandMint} from "./interfaces/ISandMint.sol";
import {SandMigrator} from "./SandMigrator.sol";
import {SandMintController} from "./SandMintController.sol";

/// @title Ethereum SAND
/// @author The Sandbox
/// @notice Upgradeable ERC-20 with separate one-for-one replacement and programme issuance.
/// @dev Initialize in the transparent proxy constructor. Preserve storage order on upgrades.
contract Sand is ERC20PermitUpgradeable, ISandMint {
    /// @notice Only this contract may replace previously burned legacy tokens.
    SandMigrator public migrator;
    /// @notice Only this contract may issue programme funding.
    SandMintController public mintController;
    /// @notice Fixed recipient of all programme issuance.
    address public programmeWallet;
    /// @notice Cumulative legacy units replaced, unaffected by new-token burns.
    uint256 public totalMigrated;
    /// @notice Cumulative economic issuance in base units, excluding migration.
    uint256 public totalIssued;
    /// @notice Cumulative holder burns of new SAND in base units.
    uint256 public totalBurned;

    /// @notice The configured programme wallet cannot receive funding.
    error InvalidWallet();
    /// @notice An operational role points to an incompatible system contract.
    error InvalidOperationalAddress();
    /// @notice The caller is not the bound migrator or controller for this entry point.
    error UnauthorizedMinter();
    /// @notice A holder must burn a positive amount.
    error ZeroBurn();

    /// @notice The proxy has bound both mint authorities and its programme recipient.
    /// @param migrator Address of the one-way migrator.
    /// @param controller Address of the economic mint controller.
    /// @param wallet Address receiving programme funds.
    event Configured(address indexed migrator, address indexed controller, address indexed wallet);

    /// @notice Lock implementation storage against direct initialization.
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @notice Initialize an empty token and create both closed mint authorities atomically.
    /// @dev CREATE runs in the proxy context, binding both contracts to this proxy without predicted addresses.
    /// @param legacy Original Ethereum SAND contract.
    /// @param operator Operational multisig, independent of the proxy administrator.
    /// @param guardian Separate emergency wallet with pause and cancellation powers.
    /// @param wallet Programme multisig receiving all approved funding.
    /// @param startsAt Earliest programme mint timestamp in Unix seconds.
    function initialize(
        address legacy,
        address operator,
        address guardian,
        address wallet,
        uint256 startsAt
    ) external initializer {
        if (wallet == address(0)) revert InvalidWallet();
        __ERC20_init("SAND", "SAND");
        __ERC20Permit_init("SAND");
        programmeWallet = wallet;
        migrator = new SandMigrator(legacy, operator, guardian);
        mintController = new SandMintController(operator, guardian, startsAt);
        // Both CREATE addresses are now known. A revert also discards both deployments.
        if (_isSystemAddress(wallet, legacy)) revert InvalidWallet();
        if (_isSystemAddress(operator, legacy)) revert InvalidOperationalAddress();
        if (_isSystemAddress(guardian, legacy)) revert InvalidOperationalAddress();
        emit Configured(address(migrator), address(mintController), wallet);
    }

    /// @inheritdoc ISandMint
    function mintForMigration(address holder, uint256 amount) external returns (bool) {
        if (msg.sender != address(migrator)) revert UnauthorizedMinter();
        totalMigrated += amount;
        _mint(holder, amount);
        return true;
    }

    /// @inheritdoc ISandMint
    function mintForProgramme(uint256 amount) external returns (bool) {
        if (msg.sender != address(mintController)) revert UnauthorizedMinter();
        totalIssued += amount;
        _mint(programmeWallet, amount);
        return true;
    }

    /// @notice Destroy tokens from the caller's own balance. Emits ERC-20 Transfer to zero.
    /// @param amount Positive number of 18-decimal base units to destroy.
    function burn(uint256 amount) external {
        if (amount == 0) revert ZeroBurn();
        totalBurned += amount;
        _burn(msg.sender, amount);
    }

    /// @notice Detect contracts that cannot act as operational or programme wallets.
    /// @param candidate Wallet address supplied during initialization.
    /// @param legacy Original Ethereum SAND address.
    /// @return True for either token or either newly created mint authority.
    function _isSystemAddress(address candidate, address legacy) private view returns (bool) {
        return
            candidate == address(this) ||
            candidate == legacy ||
            candidate == address(migrator) ||
            candidate == address(mintController);
    }
}
