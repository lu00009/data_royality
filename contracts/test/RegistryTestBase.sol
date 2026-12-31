// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {DataRoyaltyRegistry} from "../src/DataRoyaltyRegistry.sol";

/// @dev Shared fixture: 3 datasets, 1 provider ($1.00, 40% share), 5% protocol fee, funded developer.
abstract contract RegistryTestBase is Test {
    uint256 internal constant PRICE = 1e6; // $1.00
    uint16 internal constant FEE_BPS = 500; // 5%
    uint16 internal constant SHARE_BPS = 4_000; // 40%

    MockUSDC internal usdc;
    DataRoyaltyRegistry internal registry;

    address internal admin = makeAddr("admin");
    address internal treasury = makeAddr("treasury");
    address internal chef = makeAddr("chef");
    address internal doctor = makeAddr("doctor");
    address internal lawyer = makeAddr("lawyer");
    address internal providerOwner = makeAddr("providerOwner");
    address internal developer = makeAddr("developer");
    address internal gateway;
    uint256 internal gatewayKey;

    uint256 internal recipes;
    uint256 internal clinic;
    uint256 internal clauses;
    uint256 internal openModel;

    function setUp() public virtual {
        (gateway, gatewayKey) = makeAddrAndKey("gateway");
        usdc = new MockUSDC();
        registry = new DataRoyaltyRegistry(usdc, admin, treasury, FEE_BPS);

        recipes = _registerDataset(chef, "Home Recipes", "cooking");
        clinic = _registerDataset(doctor, "Clinic Notes", "medical");
        clauses = _registerDataset(lawyer, "Contract Clauses", "legal");
        vm.prank(providerOwner);
        openModel = registry.registerProvider("OpenModel", gateway, PRICE, SHARE_BPS);

        vm.startPrank(developer);
        usdc.faucet();
        usdc.approve(address(registry), type(uint256).max);
        vm.stopPrank();
    }

    function _registerDataset(address owner, string memory name, string memory category) internal returns (uint256) {
        vm.prank(owner);
        return registry.registerDataset(name, category, keccak256(bytes(name)), keccak256("CC-BY-4.0"));
    }

    function _quote(uint256[] memory ids, uint256 nonce) internal view returns (DataRoyaltyRegistry.Quote memory) {
        return DataRoyaltyRegistry.Quote({
            providerId: openModel,
            payer: developer,
            price: PRICE,
            datasetIdsHash: keccak256(abi.encodePacked(ids)),
            queryHash: keccak256("question"),
            nonce: nonce,
            expiry: uint64(block.timestamp + 5 minutes)
        });
    }

    /// @dev Builds the EIP-712 digest from the spec, without calling the contract's own hashQuote,
    /// so an encoding mistake in the contract makes these tests fail.
    function _digest(DataRoyaltyRegistry.Quote memory q) internal view returns (bytes32) {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("DataRoyalty"),
                keccak256("1"),
                block.chainid,
                address(registry)
            )
        );
        bytes32 typeHash = keccak256(
            "Quote(uint256 providerId,address payer,uint256 price,bytes32 datasetIdsHash,bytes32 queryHash,uint256 nonce,uint64 expiry)"
        );
        bytes32 structHash = keccak256(
            abi.encode(typeHash, q.providerId, q.payer, q.price, q.datasetIdsHash, q.queryHash, q.nonce, q.expiry)
        );
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    function _sign(DataRoyaltyRegistry.Quote memory q, uint256 key) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, _digest(q));
        return abi.encodePacked(r, s, v);
    }

    /// @dev Signs with the real gateway key and pays as the developer.
    function _pay(uint256[] memory ids, uint256 nonce) internal {
        DataRoyaltyRegistry.Quote memory q = _quote(ids, nonce);
        bytes memory sig = _sign(q, gatewayKey);
        vm.prank(developer);
        registry.payForQuery(q, sig, ids);
    }

    function _ids(uint256 a) internal pure returns (uint256[] memory ids) {
        ids = new uint256[](1);
        ids[0] = a;
    }

    function _ids(uint256 a, uint256 b) internal pure returns (uint256[] memory ids) {
        ids = new uint256[](2);
        ids[0] = a;
        ids[1] = b;
    }
}
