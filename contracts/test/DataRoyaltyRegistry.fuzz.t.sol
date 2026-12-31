// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {DataRoyaltyRegistry} from "../src/DataRoyaltyRegistry.sol";
import {RegistryTestBase} from "./RegistryTestBase.sol";

contract DataRoyaltyRegistryFuzzTest is RegistryTestBase {
    /// @dev Pays through the real entry point and compares credited balances with the payment.
    function testFuzz_PayForQuery_PartsAlwaysSumToPrice(uint256 price, uint16 feeBps, uint16 shareBps, uint256 count)
        public
    {
        price = bound(price, 1, type(uint128).max);
        feeBps = uint16(bound(feeBps, 0, 500));
        shareBps = uint16(bound(shareBps, 1_000, 9_000));
        count = bound(count, 1, 10);

        vm.prank(admin);
        registry.setProtocolFee(feeBps);
        vm.prank(providerOwner);
        registry.updateProvider(openModel, price, shareBps, gateway);
        deal(address(usdc), developer, price);

        uint256[] memory ids = new uint256[](count);
        address[] memory owners = new address[](count);
        for (uint256 i = 0; i < count; i++) {
            owners[i] = address(uint160(0x1000 + i));
            ids[i] = _registerDataset(owners[i], "Data", "misc");
        }

        DataRoyaltyRegistry.Quote memory q = _quote(ids, 1);
        q.price = price;
        bytes memory sig = _sign(q, gatewayKey);
        vm.prank(developer);
        registry.payForQuery(q, sig, ids);

        uint256 contributors;
        for (uint256 i = 0; i < count; i++) {
            assertEq(registry.balances(owners[i]), registry.balances(owners[0]), "datasets must be paid equally");
            contributors += registry.balances(owners[i]);
        }
        uint256 protocol = registry.balances(treasury);
        assertEq(registry.balances(providerOwner) + contributors + protocol, price, "parts must sum to price");
        assertEq(usdc.balanceOf(address(registry)), price);

        // Dust is at most 1 unit from rounding down the two shares, plus count - 1 from dividing
        // the contributor pool.
        uint256 fee = price * feeBps / 10_000;
        assertGe(protocol, fee);
        assertLe(protocol - fee, count, "dust must stay negligible");
    }

    /// @dev A caller with no earnings gets nothing, and nobody else's balance moves.
    function testFuzz_Withdraw_StrangerCannotTakeFunds(address caller) public {
        vm.assume(caller != chef && caller != doctor && caller != providerOwner && caller != treasury);
        _pay(_ids(recipes, clinic), 1);
        uint256 walletBefore = usdc.balanceOf(caller);

        vm.prank(caller);
        vm.expectRevert(DataRoyaltyRegistry.NothingToWithdraw.selector);
        registry.withdraw();

        assertEq(usdc.balanceOf(caller), walletBefore);
        assertEq(registry.balances(chef), 190_000);
        assertEq(registry.balances(doctor), 190_000);
        assertEq(registry.balances(providerOwner), 570_000);
        assertEq(registry.balances(treasury), 50_000);
    }

    /// @dev A party with earnings receives exactly their own and leaves the others untouched.
    function testFuzz_Withdraw_PartyGetsOnlyTheirOwn(uint256 seed) public {
        _pay(_ids(recipes, clinic), 1);
        address[4] memory parties = [chef, doctor, providerOwner, treasury];
        uint256 pick = bound(seed, 0, 3);
        uint256 owed = registry.balances(parties[pick]);

        vm.prank(parties[pick]);
        registry.withdraw();

        assertEq(usdc.balanceOf(parties[pick]), owed);
        assertEq(usdc.balanceOf(address(registry)), PRICE - owed);
        for (uint256 i = 0; i < 4; i++) {
            if (i != pick) assertGt(registry.balances(parties[i]), 0);
        }
    }

    /// @dev Only the gateway's key can authorise a payment.
    function testFuzz_PayForQuery_RejectsAnyOtherKey(uint256 key) public {
        key = boundPrivateKey(key);
        vm.assume(vm.addr(key) != gateway);
        uint256[] memory ids = _ids(recipes);
        DataRoyaltyRegistry.Quote memory q = _quote(ids, 1);
        bytes memory sig = _sign(q, key);
        vm.prank(developer);
        vm.expectRevert(DataRoyaltyRegistry.WrongSigner.selector);
        registry.payForQuery(q, sig, ids);
    }
}
