// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

/// @title DataRoyaltyRegistry
/// @notice Splits each AI query payment between the model provider, the owners of the datasets
/// that were used, and the protocol.
/// @dev The contract enforces payment for DECLARED usage. It cannot prove which data influenced a
/// model's answer: it trusts the dataset list signed by the provider's gateway, and publishes that
/// list so contributors can audit it.
///
/// The only role is DEFAULT_ADMIN_ROLE, which can set the capped fee and pause payments. The admin
/// cannot touch balances, block withdrawals or change past records.
contract DataRoyaltyRegistry is AccessControl, Pausable, EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ---------------------------------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------------------------------

    struct Dataset {
        uint256 id;
        address owner;
        bytes32 contentHash;
        bytes32 licenseHash;
        string name;
        string category;
        bool active;
        uint64 createdAt;
        uint256 totalEarned;
        uint64 timesUsed;
    }

    struct Provider {
        uint256 id;
        address owner;
        address gatewaySigner;
        string name;
        uint256 pricePerQuery;
        uint16 contributorShareBps;
        bool active;
        uint256 totalEarned;
        uint64 queryCount;
    }

    /// @dev An offer signed off-chain by a provider's gateway (EIP-712 typed data).
    struct Quote {
        uint256 providerId;
        address payer;
        uint256 price;
        bytes32 datasetIdsHash; // keccak256(abi.encodePacked(uint256[] datasetIds))
        bytes32 queryHash;
        uint256 nonce;
        uint64 expiry; // last second at which the quote is still valid
    }

    // ---------------------------------------------------------------------------------------------
    // Constants and storage
    // ---------------------------------------------------------------------------------------------

    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_PROTOCOL_FEE_BPS = 500;
    uint256 public constant MIN_CONTRIBUTOR_SHARE_BPS = 1_000;
    uint256 public constant MAX_CONTRIBUTOR_SHARE_BPS = 9_000;
    uint256 public constant MAX_DATASETS = 10;

    /// @notice EIP-712 type hash of `Quote`.
    bytes32 public constant QUOTE_TYPEHASH = keccak256(
        "Quote(uint256 providerId,address payer,uint256 price,bytes32 datasetIdsHash,bytes32 queryHash,uint256 nonce,uint64 expiry)"
    );

    /// @notice Stablecoin used for all payments. Must not charge a fee on transfer.
    IERC20 public immutable paymentToken;
    /// @notice Address credited with the protocol's part of each payment.
    address public immutable treasury;
    /// @notice Protocol fee in basis points, taken before the provider/contributor split.
    uint16 public protocolFeeBps;

    /// @notice Number of registered datasets. Ids run from 1 to this value.
    uint256 public datasetCount;
    /// @notice Number of registered providers. Ids run from 1 to this value.
    uint256 public providerCount;
    /// @notice Number of queries paid across all providers.
    uint256 public queryCount;
    /// @notice Block in which each paid query was recorded. Queries are numbered from 1 to
    /// `queryCount`. Lets anyone fetch the exact events to audit without scanning the whole chain,
    /// which public nodes do not allow.
    mapping(uint256 queryNumber => uint256 blockNumber) public queryBlocks;

    /// @notice Earnings that an address can withdraw.
    mapping(address account => uint256 amount) public balances;
    /// @notice Whether a provider's quote nonce has already been paid.
    mapping(uint256 providerId => mapping(uint256 nonce => bool used)) public usedNonces;

    mapping(uint256 id => Dataset) private _datasets;
    mapping(uint256 id => Provider) private _providers;

    // ---------------------------------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------------------------------

    event DatasetRegistered(
        uint256 indexed datasetId,
        address indexed owner,
        string name,
        string category,
        bytes32 contentHash,
        bytes32 licenseHash
    );
    event DatasetActiveSet(uint256 indexed datasetId, bool active);
    event ProviderRegistered(
        uint256 indexed providerId,
        address indexed owner,
        string name,
        address gatewaySigner,
        uint256 pricePerQuery,
        uint16 contributorShareBps
    );
    event ProviderUpdated(
        uint256 indexed providerId, uint256 pricePerQuery, uint16 contributorShareBps, address gatewaySigner
    );
    event ProviderActiveSet(uint256 indexed providerId, bool active);
    event QueryPaid(
        uint256 indexed providerId,
        address indexed payer,
        bytes32 indexed queryHash,
        uint256 price,
        uint256[] datasetIds,
        uint256 providerAmount,
        uint256 contributorAmount,
        uint256 protocolAmount
    );
    event DatasetPaid(uint256 indexed datasetId, address indexed owner, uint256 amount, bytes32 indexed queryHash);
    event ProtocolFeeSet(uint256 feeBps);
    event Withdrawn(address indexed account, uint256 amount);

    // ---------------------------------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------------------------------

    error ZeroAddress();
    error EmptyText();
    error ZeroContentHash();
    error ZeroPrice();
    error FeeTooHigh(uint256 feeBps);
    error ShareOutOfRange(uint256 shareBps);
    error NotOwner();
    error DatasetNotFound(uint256 datasetId);
    error DatasetInactive(uint256 datasetId);
    error DuplicateDataset(uint256 datasetId);
    error InvalidDatasetCount(uint256 count);
    error DatasetIdsMismatch();
    error ProviderNotFound(uint256 providerId);
    error ProviderInactive(uint256 providerId);
    error QuoteExpired(uint64 expiry);
    error NonceAlreadyUsed(uint256 nonce);
    error WrongPayer(address expected);
    error StalePrice(uint256 quoted, uint256 current);
    error WrongSigner();
    error NothingToWithdraw();

    // ---------------------------------------------------------------------------------------------
    // Setup
    // ---------------------------------------------------------------------------------------------

    /// @notice Deploys the registry.
    /// @param token Payment stablecoin.
    /// @param admin Address that can set the fee and pause payments.
    /// @param treasury_ Address that receives the protocol's part of each payment.
    /// @param feeBps Initial protocol fee in basis points, at most 500 (5%).
    constructor(IERC20 token, address admin, address treasury_, uint16 feeBps) EIP712("DataRoyalty", "1") {
        if (address(token) == address(0) || admin == address(0) || treasury_ == address(0)) revert ZeroAddress();
        paymentToken = token;
        treasury = treasury_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _setProtocolFee(feeBps);
    }

    // ---------------------------------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------------------------------

    /// @notice Sets the protocol fee for future payments. Admin only.
    /// @param feeBps New fee in basis points, at most 500 (5%).
    function setProtocolFee(uint16 feeBps) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setProtocolFee(feeBps);
    }

    /// @notice Stops new payments. Withdrawals keep working. Admin only.
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    /// @notice Allows payments again. Admin only.
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // ---------------------------------------------------------------------------------------------
    // Datasets
    // ---------------------------------------------------------------------------------------------

    /// @notice Registers a dataset owned by the caller. The data itself stays off-chain.
    /// @param name Display name.
    /// @param category Topic label, for example "cooking".
    /// @param contentHash Hash of the dataset file.
    /// @param licenseHash Hash of the licence text, or zero if there is none.
    /// @return id Id of the new dataset, starting at 1.
    function registerDataset(string calldata name, string calldata category, bytes32 contentHash, bytes32 licenseHash)
        external
        returns (uint256 id)
    {
        if (bytes(name).length == 0 || bytes(category).length == 0) revert EmptyText();
        if (contentHash == bytes32(0)) revert ZeroContentHash();

        id = ++datasetCount;
        _datasets[id] = Dataset({
            id: id,
            owner: msg.sender,
            contentHash: contentHash,
            licenseHash: licenseHash,
            name: name,
            category: category,
            active: true,
            createdAt: uint64(block.timestamp),
            totalEarned: 0,
            timesUsed: 0
        });
        emit DatasetRegistered(id, msg.sender, name, category, contentHash, licenseHash);
    }

    /// @notice Turns a dataset on or off for future payments. Past records and earnings are kept.
    /// @param id Dataset id. The caller must own it.
    /// @param active Whether the dataset can be used in new payments.
    function setDatasetActive(uint256 id, bool active) external {
        Dataset storage dataset = _existingDataset(id);
        if (dataset.owner != msg.sender) revert NotOwner();
        dataset.active = active;
        emit DatasetActiveSet(id, active);
    }

    // ---------------------------------------------------------------------------------------------
    // Providers
    // ---------------------------------------------------------------------------------------------

    /// @notice Registers a model provider owned by the caller.
    /// @param name Display name.
    /// @param gatewaySigner Address whose key signs this provider's quotes.
    /// @param pricePerQuery Price of one query, in payment token units.
    /// @param contributorShareBps Contributors' part of the amount left after the protocol fee,
    /// from 1000 (10%) to 9000 (90%).
    /// @return id Id of the new provider, starting at 1.
    function registerProvider(
        string calldata name,
        address gatewaySigner,
        uint256 pricePerQuery,
        uint16 contributorShareBps
    ) external returns (uint256 id) {
        if (bytes(name).length == 0) revert EmptyText();
        _checkProviderTerms(pricePerQuery, contributorShareBps, gatewaySigner);

        id = ++providerCount;
        _providers[id] = Provider({
            id: id,
            owner: msg.sender,
            gatewaySigner: gatewaySigner,
            name: name,
            pricePerQuery: pricePerQuery,
            contributorShareBps: contributorShareBps,
            active: true,
            totalEarned: 0,
            queryCount: 0
        });
        emit ProviderRegistered(id, msg.sender, name, gatewaySigner, pricePerQuery, contributorShareBps);
    }

    /// @notice Changes a provider's terms. Unpaid quotes with the old price or signer stop working.
    /// @param id Provider id. The caller must own it.
    /// @param pricePerQuery New price of one query.
    /// @param contributorShareBps New contributor share, from 1000 to 9000.
    /// @param gatewaySigner New quote signer.
    function updateProvider(uint256 id, uint256 pricePerQuery, uint16 contributorShareBps, address gatewaySigner)
        external
    {
        Provider storage provider = _ownedProvider(id);
        _checkProviderTerms(pricePerQuery, contributorShareBps, gatewaySigner);
        provider.pricePerQuery = pricePerQuery;
        provider.contributorShareBps = contributorShareBps;
        provider.gatewaySigner = gatewaySigner;
        emit ProviderUpdated(id, pricePerQuery, contributorShareBps, gatewaySigner);
    }

    /// @notice Turns a provider on or off for future payments.
    /// @param id Provider id. The caller must own it.
    /// @param active Whether the provider can be paid for new queries.
    function setProviderActive(uint256 id, bool active) external {
        _ownedProvider(id).active = active;
        emit ProviderActiveSet(id, active);
    }

    // ---------------------------------------------------------------------------------------------
    // Payments
    // ---------------------------------------------------------------------------------------------

    /// @notice Pays for one query and splits the payment. Approve `q.price` to this contract first.
    /// @dev EIP-712 flow: the gateway signs the quote off-chain, and the contract rebuilds the same
    /// digest and recovers the signer. The digest covers the chain id and this contract's address,
    /// so a quote cannot be replayed elsewhere. Only the hash of the dataset ids is signed; the ids
    /// themselves are passed alongside and must match that hash.
    /// @param q Quote issued by the provider's gateway.
    /// @param sig Gateway signature over the quote.
    /// @param datasetIds Datasets used by the query, in the order that was hashed into the quote.
    function payForQuery(Quote calldata q, bytes calldata sig, uint256[] calldata datasetIds)
        external
        whenNotPaused
        nonReentrant
    {
        if (block.timestamp > q.expiry) revert QuoteExpired(q.expiry);
        if (usedNonces[q.providerId][q.nonce]) revert NonceAlreadyUsed(q.nonce);
        usedNonces[q.providerId][q.nonce] = true;

        if (q.payer != msg.sender) revert WrongPayer(q.payer);
        Provider storage provider = _existingProvider(q.providerId);
        if (!provider.active) revert ProviderInactive(q.providerId);
        if (q.price != provider.pricePerQuery) revert StalePrice(q.price, provider.pricePerQuery);

        if (keccak256(abi.encodePacked(datasetIds)) != q.datasetIdsHash) revert DatasetIdsMismatch();
        if (ECDSA.recoverCalldata(hashQuote(q), sig) != provider.gatewaySigner) revert WrongSigner();
        _checkDatasets(datasetIds);

        paymentToken.safeTransferFrom(msg.sender, address(this), q.price);
        _splitPayment(q, provider, datasetIds);
    }

    /// @notice Sends the caller all of their earnings. Works even while payments are paused.
    function withdraw() external nonReentrant {
        uint256 amount = balances[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        balances[msg.sender] = 0;
        emit Withdrawn(msg.sender, amount);
        paymentToken.safeTransfer(msg.sender, amount);
    }

    // ---------------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------------

    /// @notice Returns a dataset, or reverts if it does not exist.
    /// @param id Dataset id.
    function getDataset(uint256 id) external view returns (Dataset memory) {
        return _existingDataset(id);
    }

    /// @notice Returns a provider, or reverts if it does not exist.
    /// @param id Provider id.
    function getProvider(uint256 id) external view returns (Provider memory) {
        return _existingProvider(id);
    }

    /// @notice Returns the EIP-712 digest that a gateway must sign for a quote.
    /// @param q Quote to hash.
    function hashQuote(Quote calldata q) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    QUOTE_TYPEHASH, q.providerId, q.payer, q.price, q.datasetIdsHash, q.queryHash, q.nonce, q.expiry
                )
            )
        );
    }

    /// @notice Computes how a payment is split. The parts always add up to `price` exactly.
    /// @dev Every named share rounds down. The protocol receives whatever is left, which is its fee
    /// plus the rounding dust, so no unit is ever lost or created.
    ///
    /// Example: $1.00, 5% fee, 40% contributor share, 2 datasets
    ///   fee 0.05 -> 0.95 left -> contributors 0.38 (0.19 each), provider 0.57, protocol 0.05
    /// @param price Payment amount.
    /// @param feeBps Protocol fee in basis points.
    /// @param shareBps Contributor share, in basis points, of the amount left after the fee.
    /// @param datasetsUsed Number of datasets that share the contributor pool.
    /// @return providerAmount Amount for the provider.
    /// @return perDataset Amount for each dataset.
    /// @return protocolAmount Amount for the protocol, including dust.
    function computeSplit(uint256 price, uint256 feeBps, uint256 shareBps, uint256 datasetsUsed)
        public
        pure
        returns (uint256 providerAmount, uint256 perDataset, uint256 protocolAmount)
    {
        uint256 remaining = price - (price * feeBps) / BPS;
        perDataset = (remaining * shareBps) / BPS / datasetsUsed;
        providerAmount = (remaining * (BPS - shareBps)) / BPS;
        protocolAmount = price - providerAmount - perDataset * datasetsUsed;
    }

    // ---------------------------------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------------------------------

    /// @dev Applies the fee cap, both at deployment and afterwards.
    function _setProtocolFee(uint16 feeBps) private {
        if (feeBps > MAX_PROTOCOL_FEE_BPS) revert FeeTooHigh(feeBps);
        protocolFeeBps = feeBps;
        emit ProtocolFeeSet(feeBps);
    }

    /// @dev Credits every party and records the usage. The loop is bounded by MAX_DATASETS.
    function _splitPayment(Quote calldata q, Provider storage provider, uint256[] calldata datasetIds) private {
        (uint256 providerAmount, uint256 perDataset, uint256 protocolAmount) =
            computeSplit(q.price, protocolFeeBps, provider.contributorShareBps, datasetIds.length);

        balances[provider.owner] += providerAmount;
        provider.totalEarned += providerAmount;
        provider.queryCount++;
        balances[treasury] += protocolAmount;
        queryBlocks[++queryCount] = block.number;

        emit QueryPaid(
            q.providerId,
            msg.sender,
            q.queryHash,
            q.price,
            datasetIds,
            providerAmount,
            perDataset * datasetIds.length,
            protocolAmount
        );

        for (uint256 i = 0; i < datasetIds.length; i++) {
            Dataset storage dataset = _datasets[datasetIds[i]];
            // += so that someone who owns several of the used datasets is paid for each one.
            balances[dataset.owner] += perDataset;
            dataset.totalEarned += perDataset;
            dataset.timesUsed++;
            emit DatasetPaid(datasetIds[i], dataset.owner, perDataset, q.queryHash);
        }
    }

    /// @dev Requires 1 to MAX_DATASETS ids, all existing, active and distinct. The pairwise
    /// duplicate check costs at most 45 comparisons.
    function _checkDatasets(uint256[] calldata datasetIds) private view {
        uint256 count = datasetIds.length;
        if (count == 0 || count > MAX_DATASETS) revert InvalidDatasetCount(count);
        for (uint256 i = 0; i < count; i++) {
            uint256 id = datasetIds[i];
            if (!_existingDataset(id).active) revert DatasetInactive(id);
            for (uint256 j = 0; j < i; j++) {
                if (datasetIds[j] == id) revert DuplicateDataset(id);
            }
        }
    }

    /// @dev Validates the terms shared by provider registration and updates.
    function _checkProviderTerms(uint256 pricePerQuery, uint16 shareBps, address gatewaySigner) private pure {
        if (gatewaySigner == address(0)) revert ZeroAddress();
        if (pricePerQuery == 0) revert ZeroPrice();
        if (shareBps < MIN_CONTRIBUTOR_SHARE_BPS || shareBps > MAX_CONTRIBUTOR_SHARE_BPS) {
            revert ShareOutOfRange(shareBps);
        }
    }

    /// @dev Loads a dataset or reverts. Registered datasets always have a non-zero owner.
    function _existingDataset(uint256 id) private view returns (Dataset storage dataset) {
        dataset = _datasets[id];
        if (dataset.owner == address(0)) revert DatasetNotFound(id);
    }

    /// @dev Loads a provider or reverts. Registered providers always have a non-zero owner.
    function _existingProvider(uint256 id) private view returns (Provider storage provider) {
        provider = _providers[id];
        if (provider.owner == address(0)) revert ProviderNotFound(id);
    }

    /// @dev Loads a provider that belongs to the caller, or reverts.
    function _ownedProvider(uint256 id) private view returns (Provider storage provider) {
        provider = _existingProvider(id);
        if (provider.owner != msg.sender) revert NotOwner();
    }
}
