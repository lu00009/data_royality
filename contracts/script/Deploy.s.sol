// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {DataRoyaltyRegistry} from "../src/DataRoyaltyRegistry.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

/// @title Deploy
/// @notice Deploys MockUSDC and the registry to Anvil or Base Sepolia. The signing key comes from
/// forge's own flags (`--account` or `--private-key`), never from this file.
contract Deploy is Script {
    error TestnetOnly(uint256 chainId);

    /// @notice Reads optional settings from the environment and deploys.
    /// ADMIN defaults to the deployer, TREASURY to the admin, PROTOCOL_FEE_BPS to 500 (5%).
    function run() external returns (MockUSDC usdc, DataRoyaltyRegistry registry) {
        // MockUSDC can be minted by anyone, so it must never back real payments.
        if (block.chainid != 31337 && block.chainid != 84532) revert TestnetOnly(block.chainid);

        address admin = vm.envOr("ADMIN", msg.sender);
        address treasury = vm.envOr("TREASURY", admin);
        uint256 feeBps = vm.envOr("PROTOCOL_FEE_BPS", uint256(500));
        // Checked before narrowing to uint16, so a large value cannot wrap into a valid fee.
        if (feeBps > 500) revert DataRoyaltyRegistry.FeeTooHigh(feeBps);

        vm.startBroadcast();
        usdc = new MockUSDC();
        // forge-lint: disable-next-line(unsafe-typecast)
        registry = new DataRoyaltyRegistry(usdc, admin, treasury, uint16(feeBps));
        vm.stopBroadcast();

        console.log("MockUSDC           ", address(usdc));
        console.log("DataRoyaltyRegistry", address(registry));
        console.log("Admin              ", admin);
        console.log("Treasury           ", treasury);
    }
}
