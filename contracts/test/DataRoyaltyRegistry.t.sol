// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {DataRoyaltyRegistry} from "../src/DataRoyaltyRegistry.sol";
import {RegistryTestBase} from "./RegistryTestBase.sol";

contract DataRoyaltyRegistryTest is RegistryTestBase {
    // --- Setup and registration ------------------------------------------------------------------

    function test_Constructor_RejectsBadArguments() public {
        vm.expectRevert(DataRoyaltyRegistry.ZeroAddress.selector);
        new DataRoyaltyRegistry(IERC20(address(0)), admin, treasury, FEE_BPS);
        vm.expectRevert(DataRoyaltyRegistry.ZeroAddress.selector);
        new DataRoyaltyRegistry(usdc, address(0), treasury, FEE_BPS);
        vm.expectRevert(DataRoyaltyRegistry.ZeroAddress.selector);
        new DataRoyaltyRegistry(usdc, admin, address(0), FEE_BPS);
        vm.expectRevert(abi.encodeWithSelector(DataRoyaltyRegistry.FeeTooHigh.selector, 501));
        new DataRoyaltyRegistry(usdc, admin, treasury, 501);
    }

    function test_Faucet_Gives100Tokens() public {
        vm.prank(chef);
        usdc.faucet();
        assertEq(usdc.balanceOf(chef), 100e6);
        assertEq(usdc.decimals(), 6);
    }

    function test_RegisterDataset_StoresRecord() public view {
        DataRoyaltyRegistry.Dataset memory d = registry.getDataset(recipes);
        assertEq(d.id, 1);
        assertEq(d.owner, chef);
        assertEq(d.name, "Home Recipes");
        assertEq(d.category, "cooking");
        assertEq(d.contentHash, keccak256("Home Recipes"));
        assertEq(d.licenseHash, keccak256("CC-BY-4.0"));
        assertTrue(d.active);
        assertEq(d.createdAt, block.timestamp);
        assertEq(d.totalEarned, 0);
        assertEq(d.timesUsed, 0);
        assertEq(registry.datasetCount(), 3);
    }

    function test_RegisterDataset_RejectsMissingFields() public {
        vm.expectRevert(DataRoyaltyRegistry.EmptyText.selector);
        registry.registerDataset("", "cooking", "hash", 0);
        vm.expectRevert(DataRoyaltyRegistry.EmptyText.selector);
        registry.registerDataset("Name", "", "hash", 0);
        vm.expectRevert(DataRoyaltyRegistry.ZeroContentHash.selector);
        registry.registerDataset("Name", "cooking", 0, 0);
    }

    function test_RegisterProvider_StoresRecord() public view {
        DataRoyaltyRegistry.Provider memory p = registry.getProvider(openModel);
        assertEq(p.id, 1);
        assertEq(p.owner, providerOwner);
        assertEq(p.gatewaySigner, gateway);
        assertEq(p.name, "OpenModel");
        assertEq(p.pricePerQuery, PRICE);
        assertEq(p.contributorShareBps, SHARE_BPS);
        assertTrue(p.active);
        assertEq(registry.providerCount(), 1);
    }

    function test_RegisterProvider_EnforcesShareBounds() public {
        registry.registerProvider("Min", gateway, PRICE, 1_000);
        registry.registerProvider("Max", gateway, PRICE, 9_000);

        vm.expectRevert(abi.encodeWithSelector(DataRoyaltyRegistry.ShareOutOfRange.selector, 999));
        registry.registerProvider("Low", gateway, PRICE, 999);
        vm.expectRevert(abi.encodeWithSelector(DataRoyaltyRegistry.ShareOutOfRange.selector, 9_001));
        registry.registerProvider("High", gateway, PRICE, 9_001);
    }

    function test_RegisterProvider_RejectsMissingFields() public {
        vm.expectRevert(DataRoyaltyRegistry.EmptyText.selector);
        registry.registerProvider("", gateway, PRICE, SHARE_BPS);
        vm.expectRevert(DataRoyaltyRegistry.ZeroAddress.selector);
        registry.registerProvider("X", address(0), PRICE, SHARE_BPS);
        vm.expectRevert(DataRoyaltyRegistry.ZeroPrice.selector);
        registry.registerProvider("X", gateway, 0, SHARE_BPS);
    }

    function test_UpdateProvider_ChangesTermsAndEnforcesBounds() public {
        address newSigner = makeAddr("newSigner");
        vm.startPrank(providerOwner);
        registry.updateProvider(openModel, 2e6, 5_000, newSigner);
        DataRoyaltyRegistry.Provider memory p = registry.getProvider(openModel);
        assertEq(p.pricePerQuery, 2e6);
        assertEq(p.contributorShareBps, 5_000);
        assertEq(p.gatewaySigner, newSigner);

        vm.expectRevert(abi.encodeWithSelector(DataRoyaltyRegistry.ShareOutOfRange.selector, 9_001));
        registry.updateProvider(openModel, 2e6, 9_001, newSigner);
    }

    function test_OnlyOwnerCanManageRecords() public {
        vm.startPrank(developer);
        vm.expectRevert(DataRoyaltyRegistry.NotOwner.selector);
        registry.setDatasetActive(recipes, false);
        vm.expectRevert(DataRoyaltyRegistry.NotOwner.selector);
        registry.updateProvider(openModel, 2e6, SHARE_BPS, gateway);
        vm.expectRevert(DataRoyaltyRegistry.NotOwner.selector);
        registry.setProviderActive(openModel, false);
    }

    function test_Getters_RejectUnknownIds() public {
        vm.expectRevert(abi.encodeWithSelector(DataRoyaltyRegistry.DatasetNotFound.selector, 99));
        registry.getDataset(99);
        vm.expectRevert(abi.encodeWithSelector(DataRoyaltyRegistry.ProviderNotFound.selector, 99));
        registry.getProvider(99);
    }

    // --- Payment split ---------------------------------------------------------------------------

    /// @dev $1.00, 5% fee, 40% share, 2 of 3 datasets used:
    /// protocol $0.05, provider $0.57, contributors $0.19 each, unused contributor $0.
    function test_PayForQuery_ExactSplitWithTwoOfThreeDatasets() public {
        uint256[] memory ids = _ids(recipes, clinic);
        bytes32 queryHash = keccak256("question");

        vm.expectEmit(address(registry));
        emit DataRoyaltyRegistry.QueryPaid(openModel, developer, queryHash, PRICE, ids, 570_000, 380_000, 50_000);
        vm.expectEmit(address(registry));
        emit DataRoyaltyRegistry.DatasetPaid(recipes, chef, 190_000, queryHash);
        vm.expectEmit(address(registry));
        emit DataRoyaltyRegistry.DatasetPaid(clinic, doctor, 190_000, queryHash);
        _pay(ids, 1);

        assertEq(registry.balances(providerOwner), 570_000);
        assertEq(registry.balances(chef), 190_000);
        assertEq(registry.balances(doctor), 190_000);
        assertEq(registry.balances(lawyer), 0);
        assertEq(registry.balances(treasury), 50_000);

        assertEq(usdc.balanceOf(developer), 99e6);
        assertEq(usdc.balanceOf(address(registry)), PRICE);
        assertEq(registry.queryCount(), 1);
        assertTrue(registry.usedNonces(openModel, 1));
        assertEq(registry.getProvider(openModel).totalEarned, 570_000);
        assertEq(registry.getProvider(openModel).queryCount, 1);
        assertEq(registry.getDataset(recipes).totalEarned, 190_000);
        assertEq(registry.getDataset(recipes).timesUsed, 1);
        assertEq(registry.getDataset(clauses).totalEarned, 0);
        assertEq(registry.getDataset(clauses).timesUsed, 0);
    }

    function test_PayForQuery_PaysOwnerForEachOfTheirDatasets() public {
        uint256 desserts = _registerDataset(chef, "Desserts", "cooking");
        _pay(_ids(recipes, desserts), 1);
        assertEq(registry.balances(chef), 380_000);
    }

    /// @dev $1.000001 across 3 datasets does not divide evenly; the protocol absorbs the dust.
    function test_ComputeSplit_DustGoesToProtocol() public view {
        (uint256 provider, uint256 perDataset, uint256 protocol) = registry.computeSplit(1_000_001, 500, 4_000, 3);
        assertEq(provider, 570_000);
        assertEq(perDataset, 126_666);
        assertEq(protocol, 50_003); // 50,000 fee + 3 dust
        assertEq(provider + perDataset * 3 + protocol, 1_000_001);
    }

    function test_PayForQuery_RecordsTheBlockOfEachQuery() public {
        vm.roll(100);
        _pay(_ids(recipes), 1);
        vm.roll(250);
        _pay(_ids(clinic), 2);
        assertEq(registry.queryCount(), 2);
        assertEq(registry.queryBlocks(1), 100);
        assertEq(registry.queryBlocks(2), 250);
        assertEq(registry.queryBlocks(3), 0);
    }

    function test_PayForQuery_AcceptsMaxDatasets() public {
        uint256[] memory ids = _manyDatasets(10);
        _pay(ids, 1);
        assertEq(registry.balances(chef), 380_000);
    }

    function test_HashQuote_MatchesEip712Spec() public view {
        DataRoyaltyRegistry.Quote memory q = _quote(_ids(recipes, clinic), 1);
        assertEq(registry.hashQuote(q), _digest(q));
    }

    // --- Withdrawals -----------------------------------------------------------------------------

    function test_Withdraw_PaysOnceThenReverts() public {
        _pay(_ids(recipes, clinic), 1);

        vm.startPrank(chef);
        registry.withdraw();
        assertEq(usdc.balanceOf(chef), 190_000);
        assertEq(registry.balances(chef), 0);

        vm.expectRevert(DataRoyaltyRegistry.NothingToWithdraw.selector);
        registry.withdraw();
    }

    function test_Withdraw_EveryPartyCanEmptyTheRegistry() public {
        _pay(_ids(recipes, clinic), 1);
        address[4] memory parties = [providerOwner, chef, doctor, treasury];
        for (uint256 i = 0; i < parties.length; i++) {
            vm.prank(parties[i]);
            registry.withdraw();
        }
        assertEq(usdc.balanceOf(providerOwner), 570_000);
        assertEq(usdc.balanceOf(treasury), 50_000);
        assertEq(usdc.balanceOf(address(registry)), 0);
    }

    // --- Rejected payments -----------------------------------------------------------------------

    function test_PayForQuery_ExpiryBoundary() public {
        uint256[] memory ids = _ids(recipes);
        DataRoyaltyRegistry.Quote memory q = _quote(ids, 1);
        uint256 snapshot = vm.snapshotState();

        vm.warp(q.expiry); // the last valid second
        _submit(q, gatewayKey, ids, "");

        vm.revertToState(snapshot);
        vm.warp(uint256(q.expiry) + 1);
        _submit(q, gatewayKey, ids, abi.encodeWithSelector(DataRoyaltyRegistry.QuoteExpired.selector, q.expiry));
    }

    function test_PayForQuery_RevertsOnReusedNonce() public {
        uint256[] memory ids = _ids(recipes);
        _pay(ids, 7);
        _submit(
            _quote(ids, 7), gatewayKey, ids, abi.encodeWithSelector(DataRoyaltyRegistry.NonceAlreadyUsed.selector, 7)
        );
    }

    function test_PayForQuery_RevertsForWrongPayer() public {
        uint256[] memory ids = _ids(recipes);
        DataRoyaltyRegistry.Quote memory q = _quote(ids, 1);
        q.payer = chef;
        _submit(q, gatewayKey, ids, abi.encodeWithSelector(DataRoyaltyRegistry.WrongPayer.selector, chef));
    }

    function test_PayForQuery_RevertsOnStalePrice() public {
        uint256[] memory ids = _ids(recipes);
        DataRoyaltyRegistry.Quote memory q = _quote(ids, 1);
        vm.prank(providerOwner);
        registry.updateProvider(openModel, 2e6, SHARE_BPS, gateway);
        _submit(q, gatewayKey, ids, abi.encodeWithSelector(DataRoyaltyRegistry.StalePrice.selector, PRICE, 2e6));
    }

    function test_PayForQuery_RevertsForWrongSigner() public {
        (, uint256 attackerKey) = makeAddrAndKey("attacker");
        uint256[] memory ids = _ids(recipes);
        _submit(_quote(ids, 1), attackerKey, ids, abi.encodeWithSelector(DataRoyaltyRegistry.WrongSigner.selector));
    }

    /// @dev A payer who edits a signed field breaks the signature.
    function test_PayForQuery_RevertsWhenSignedFieldIsEdited() public {
        uint256[] memory ids = _ids(recipes);
        DataRoyaltyRegistry.Quote memory q = _quote(ids, 1);
        bytes memory sig = _sign(q, gatewayKey);
        q.expiry += 1 days;
        vm.prank(developer);
        vm.expectRevert(DataRoyaltyRegistry.WrongSigner.selector);
        registry.payForQuery(q, sig, ids);
    }

    function test_PayForQuery_RevertsOnTamperedDatasetIds() public {
        DataRoyaltyRegistry.Quote memory q = _quote(_ids(recipes, clinic), 1);
        _submit(
            q,
            gatewayKey,
            _ids(recipes, clauses),
            abi.encodeWithSelector(DataRoyaltyRegistry.DatasetIdsMismatch.selector)
        );
    }

    function test_PayForQuery_RevertsOnInvalidDatasets() public {
        _expectDatasetRevert(
            _ids(recipes, recipes), abi.encodeWithSelector(DataRoyaltyRegistry.DuplicateDataset.selector, recipes)
        );
        _expectDatasetRevert(_ids(99), abi.encodeWithSelector(DataRoyaltyRegistry.DatasetNotFound.selector, 99));
        _expectDatasetRevert(
            new uint256[](0), abi.encodeWithSelector(DataRoyaltyRegistry.InvalidDatasetCount.selector, 0)
        );
        _expectDatasetRevert(
            _manyDatasets(11), abi.encodeWithSelector(DataRoyaltyRegistry.InvalidDatasetCount.selector, 11)
        );
    }

    function test_PayForQuery_RevertsForUnknownOrInactiveProvider() public {
        uint256[] memory ids = _ids(recipes);
        DataRoyaltyRegistry.Quote memory q = _quote(ids, 1);
        q.providerId = 99;
        _submit(q, gatewayKey, ids, abi.encodeWithSelector(DataRoyaltyRegistry.ProviderNotFound.selector, 99));

        vm.prank(providerOwner);
        registry.setProviderActive(openModel, false);
        _submit(
            _quote(ids, 1),
            gatewayKey,
            ids,
            abi.encodeWithSelector(DataRoyaltyRegistry.ProviderInactive.selector, openModel)
        );
    }

    function test_PayForQuery_RevertsWithoutAllowance() public {
        vm.prank(developer);
        usdc.approve(address(registry), 0);
        _submit(
            _quote(_ids(recipes), 1),
            gatewayKey,
            _ids(recipes),
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(registry), 0, PRICE)
        );
        // The whole transaction rolled back, so the quote can still be paid after approving.
        assertFalse(registry.usedNonces(openModel, 1));
    }

    function test_DeactivatedDataset_BlocksPaymentsButKeepsEarnings() public {
        _pay(_ids(recipes), 1);
        vm.prank(chef);
        registry.setDatasetActive(recipes, false);

        _expectDatasetRevert(
            _ids(recipes), abi.encodeWithSelector(DataRoyaltyRegistry.DatasetInactive.selector, recipes)
        );
        assertEq(registry.getDataset(recipes).totalEarned, 380_000);
        vm.prank(chef);
        registry.withdraw();
        assertEq(usdc.balanceOf(chef), 380_000);

        vm.prank(chef);
        registry.setDatasetActive(recipes, true);
        _pay(_ids(recipes), 2);
    }

    // --- Admin -----------------------------------------------------------------------------------

    function test_Pause_BlocksPaymentsButNotWithdrawals() public {
        uint256[] memory ids = _ids(recipes);
        _pay(ids, 1);

        vm.prank(admin);
        registry.pause();
        _submit(_quote(ids, 2), gatewayKey, ids, abi.encodeWithSelector(Pausable.EnforcedPause.selector));
        vm.prank(chef);
        registry.withdraw();
        assertEq(usdc.balanceOf(chef), 380_000);

        vm.prank(admin);
        registry.unpause();
        _pay(ids, 2);
    }

    function test_SetProtocolFee_AppliesToNextPaymentAndIsCapped() public {
        vm.startPrank(admin);
        registry.setProtocolFee(500); // the cap itself is allowed
        vm.expectRevert(abi.encodeWithSelector(DataRoyaltyRegistry.FeeTooHigh.selector, 501));
        registry.setProtocolFee(501);
        vm.expectEmit(address(registry));
        emit DataRoyaltyRegistry.ProtocolFeeSet(0);
        registry.setProtocolFee(0);
        vm.stopPrank();

        _pay(_ids(recipes, clinic), 1);
        assertEq(registry.balances(treasury), 0);
        assertEq(registry.balances(providerOwner), 600_000);
        assertEq(registry.balances(chef), 200_000);
    }

    function test_AdminFunctions_RejectNonAdmin() public {
        bytes memory err = abi.encodeWithSelector(
            IAccessControl.AccessControlUnauthorizedAccount.selector, developer, registry.DEFAULT_ADMIN_ROLE()
        );
        vm.startPrank(developer);
        vm.expectRevert(err);
        registry.setProtocolFee(100);
        vm.expectRevert(err);
        registry.pause();
        vm.expectRevert(err);
        registry.unpause();
    }

    // --- Helpers ---------------------------------------------------------------------------------

    /// @dev Signs `q` with `key` and submits it as the developer. Empty `err` means it must succeed.
    function _submit(DataRoyaltyRegistry.Quote memory q, uint256 key, uint256[] memory ids, bytes memory err) internal {
        bytes memory sig = _sign(q, key);
        if (err.length != 0) vm.expectRevert(err);
        vm.prank(developer);
        registry.payForQuery(q, sig, ids);
    }

    /// @dev Submits a correctly signed quote for `ids`, so only the dataset checks can reject it.
    function _expectDatasetRevert(uint256[] memory ids, bytes memory err) internal {
        _submit(_quote(ids, 1_000), gatewayKey, ids, err);
    }

    function _manyDatasets(uint256 count) internal returns (uint256[] memory ids) {
        ids = new uint256[](count);
        for (uint256 i = 0; i < count; i++) {
            ids[i] = _registerDataset(chef, "Batch", "cooking");
        }
    }
}
