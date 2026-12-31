// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title MockUSDC
/// @notice Worthless test stablecoin with a public faucet. Testnet only, never deploy to mainnet.
contract MockUSDC is ERC20 {
    /// @notice Amount minted by each faucet call: 100 tokens at 6 decimals.
    uint256 public constant FAUCET_AMOUNT = 100e6;

    /// @notice Creates the token with no initial supply.
    constructor() ERC20("Mock USD Coin", "mUSDC") {}

    /// @notice Matches the 6 decimals of real USDC.
    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Mints 100 test tokens to the caller. Callable by anyone, any number of times.
    function faucet() external {
        _mint(msg.sender, FAUCET_AMOUNT);
    }
}
