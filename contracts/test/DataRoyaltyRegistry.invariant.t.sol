// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {DataRoyaltyRegistry} from "../src/DataRoyaltyRegistry.sol";
import {RegistryTestBase} from "./RegistryTestBase.sol";

/// @dev The fuzzer calls the `act_` functions in random order and with random inputs. Small ranges
/// for owners, prices and nonces make collisions (shared owners, reused nonces) common.
contract DataRoyaltyRegistryInvariantTest is RegistryTestBase {
    uint256 internal constant NONCE_RANGE = 40;

    address[] internal parties;
    uint256 internal totalPaid;
    uint256 internal totalWithdrawn;
    uint256 internal payments;
    mapping(uint256 nonce => uint256 count) internal timesNoncePaid;

    function setUp() public override {
        super.setUp();
        parties = [chef, doctor, lawyer, providerOwner, treasury];

        bytes4[] memory selectors = new bytes4[](6);
        selectors[0] = this.act_pay.selector;
        selectors[1] = this.act_withdraw.selector;
        selectors[2] = this.act_registerDataset.selector;
        selectors[3] = this.act_toggleDataset.selector;
        selectors[4] = this.act_changeTerms.selector;
        selectors[5] = this.act_togglePause.selector;
        targetSelector(FuzzSelector({addr: address(this), selectors: selectors}));
        targetContract(address(this));
    }

    // --- Actions ---------------------------------------------------------------------------------

    /// @dev Submits a freshly signed quote whose nonce may already be used. The outcome must match
    /// what the contract's state predicts.
    function act_pay(uint256 nonce, uint256 start, uint256 count) external {
        nonce = bound(nonce, 1, NONCE_RANGE);
        uint256 total = registry.datasetCount();
        count = bound(count, 1, total < 10 ? total : 10);
        start = bound(start, 0, total - 1);

        uint256[] memory ids = new uint256[](count);
        bool allActive = true;
        for (uint256 i = 0; i < count; i++) {
            ids[i] = (start + i) % total + 1;
            allActive = allActive && registry.getDataset(ids[i]).active;
        }

        DataRoyaltyRegistry.Quote memory q = _quote(ids, nonce);
        q.price = registry.getProvider(openModel).pricePerQuery;
        deal(address(usdc), developer, q.price);
        bytes memory sig = _sign(q, gatewayKey);
        bool shouldSucceed = allActive && timesNoncePaid[nonce] == 0 && !registry.paused();

        vm.prank(developer);
        try registry.payForQuery(q, sig, ids) {
            assertTrue(shouldSucceed, "payment should have been rejected");
            timesNoncePaid[nonce]++;
            totalPaid += q.price;
            payments++;
        } catch {
            assertFalse(shouldSucceed, "valid payment was rejected");
        }
    }

    function act_withdraw(uint256 who) external {
        address party = parties[bound(who, 0, parties.length - 1)];
        uint256 owed = registry.balances(party);
        if (owed == 0) return;
        vm.prank(party);
        registry.withdraw(); // must work even while paused
        totalWithdrawn += owed;
    }

    function act_registerDataset(uint256 who) external {
        _registerDataset(parties[bound(who, 0, parties.length - 1)], "Data", "misc");
    }

    function act_toggleDataset(uint256 id) external {
        DataRoyaltyRegistry.Dataset memory d = registry.getDataset(bound(id, 1, registry.datasetCount()));
        vm.prank(d.owner);
        registry.setDatasetActive(d.id, !d.active);
    }

    function act_changeTerms(uint256 price, uint16 shareBps, uint16 feeBps) external {
        vm.prank(providerOwner);
        registry.updateProvider(openModel, bound(price, 1, 1_000e6), uint16(bound(shareBps, 1_000, 9_000)), gateway);
        vm.prank(admin);
        registry.setProtocolFee(uint16(bound(feeBps, 0, 500)));
    }

    function act_togglePause() external {
        bool paused = registry.paused();
        vm.prank(admin);
        paused ? registry.unpause() : registry.pause();
    }

    // --- Invariants ------------------------------------------------------------------------------

    /// @dev Holds because no action sends tokens straight to the registry. Such a transfer would
    /// only leave a surplus: the registry can never owe more than it holds.
    function invariant_TokenBalanceEqualsSumOfBalances() public view {
        uint256 owed;
        for (uint256 i = 0; i < parties.length; i++) {
            owed += registry.balances(parties[i]);
        }
        assertEq(usdc.balanceOf(address(registry)), owed);
        assertEq(totalPaid - totalWithdrawn, owed);
    }

    function invariant_NonceIsNeverPaidTwice() public view {
        uint256 used;
        for (uint256 nonce = 1; nonce <= NONCE_RANGE; nonce++) {
            assertLe(timesNoncePaid[nonce], 1);
            assertEq(registry.usedNonces(openModel, nonce), timesNoncePaid[nonce] == 1);
            used += timesNoncePaid[nonce];
        }
        assertEq(registry.queryCount(), used);
        assertEq(payments, used);
    }

    /// @dev Lifetime records only grow with payments and are not reduced by withdrawals.
    function invariant_LifetimeEarningsNeverExceedPayments() public view {
        uint256 earned = registry.getProvider(openModel).totalEarned;
        for (uint256 id = 1; id <= registry.datasetCount(); id++) {
            earned += registry.getDataset(id).totalEarned;
        }
        assertLe(earned, totalPaid);
        // The protocol gets at most 5% plus dust of up to 11 units per payment.
        assertGe(earned + totalPaid * 500 / 10_000 + payments * 11 + 1, totalPaid);
    }
}
