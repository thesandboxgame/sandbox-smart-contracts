# SAND balances and roles on 21 December 2026

This snapshot lists positive findings for 48 of 228 addresses checked. The inputs were unique addresses from the top-level mainnet and polygon deployment JSON files in workspace packages, plus Ethereum addresses in [the historic operator list](../core/data/sand_super_operators_to_keep.json). Names come from local records. The same address may have multiple aliases.

For each address I queried legacy SAND `balanceOf` and `isSuperOperator`, LAND `isMinter` and `isSuperOperator`, plus Ethereum SAND `isExecutionOperator`, via read-only Multicall3 calls at the indicated blocks. No LAND super operators were found within this set. Rows with zero balances and none of these roles are omitted, including contracts that depend on SAND solely as a payment method. See [the impact analysis](IMPACT.md) for those.

A balance alone establishes neither ownership nor recoverability. Roles indicate authority, not current activity. Review obligations and actual callers before proposing any change. This sample excludes unknown third parties and is not an exhaustive permissions history.

## Separate Polygon authority check on 28 December 2026

At [Polygon block 99,861,726](https://polygonscan.com/block/99861726) (`0xa342c231a0c1006dfdce24344b80d9379516468b788536100085f6cd493f7b57`), the [legacy Polygon SAND](https://polygonscan.com/address/0xBbba073C31bF03b8ACf7c28EF0738DeCF3695683#code) runtime matched [the deployment record](../core/deployments/polygon/PolygonSand.json) after inserting the fourth constructor argument at all five immutable offsets.

| Control | Observed address |
|---|---|
| Immutable operator | `0xe75Ce341C98400a45F579e32C95fF49681Fc93fa` |
| Owner and admin | `0xfD30a48Bc6c56E24B0ebF1B0117d750e2CFf7531` |
| Child-chain manager | `0xA6FA4fB5f76172d178d61B04b0ecd319C5d1C0aa` |
| Trusted forwarder | `0x53E74728531e72fDa9B0CC0975CD0B49278c6032` |

**The mapped role sample misses the immutable operator.** [SandBaseToken](../core/src/solc_0.8/Sand/SandBaseToken.sol) passes the execution admin into [ERC20BaseToken](../core/src/solc_0.8/common/BaseWithStorage/ERC20/ERC20BaseToken.sol). Delegated transfers, approvals and burns check this address separately. Its `isSuperOperator` result was false and its runtime was empty. These observations cannot identify the custodian. Changing admin or revoking mapped grants leaves this authority intact. [Historical LAND configuration](../deploy/hardhat.config.ts) names the same address. Confirm current LAND administration separately.

The tables below retain the original December 21 sample. For sign-off, archive the complete address inputs including negative results, RPC responses, block numbers and hashes, source revisions, role histories and cross-chain message IDs. The package does not yet reproduce that wider historical scan.

## Ethereum at [block 26678816](https://etherscan.io/block/26678816)

Checked 125 addresses. Balances use 18 decimal places and are shown in whole-token units.

| Record | Address | Legacy SAND | Roles |
|---|---|---:|---|
| `ERC20_POLYGON_BRIDGE` | [`0x40ec5b33f54e0e8a33a975908c5ba1c14e5bbbdf`](https://etherscan.io/address/0x40ec5b33f54e0e8a33a975908c5ba1c14e5bbbdf) | 121,111,261.622713858338169155 | — |
| `UNI_SAND_ETH` | [`0x3dd49f67e9d5bc4c5e6634b3f70bfd9dc1b6bd74`](https://etherscan.io/address/0x3dd49f67e9d5bc4c5e6634b3f70bfd9dc1b6bd74) | 4,072,488.724773806976453772 | — |
| `Multi_Giveaway_1` | [`0xa21342f796996954284b8dc6aae7ecbf8f83a9e4`](https://etherscan.io/address/0xa21342f796996954284b8dc6aae7ecbf8f83a9e4) | 569,953.131442810612619668 | — |
| `LandWeightedSANDRewardPool` | [`0xeae6fd7d8c1740f3f1b03e9a5c35793cd260b9a6`](https://etherscan.io/address/0xeae6fd7d8c1740f3f1b03e9a5c35793cd260b9a6) | 80,505.246784826741924505 | — |
| `SANDRewardPool` | [`0xce7467531f0fa949e6cd09a3b8f39e287eec33b8`](https://etherscan.io/address/0xce7467531f0fa949e6cd09a3b8f39e287eec33b8) | 3,414.281427783403592656 | — |
| `ROOT_CHAIN_MANAGER_PROXY` | [`0xa0c68c638235ee32657e8f720a23cec1bfc77c77`](https://etherscan.io/address/0xa0c68c638235ee32657e8f720a23cec1bfc77c77) | 1,069.45274 | — |
| `AssetSignedAuction` | [`0x921fd42f147b26b51aa3c7fa3f2e2ce7704c2858`](https://etherscan.io/address/0x921fd42f147b26b51aa3c7fa3f2e2ce7704c2858) | 932.202908927033485032 | SAND super operator |
| `RaffleTheDoggies` | [`0xc7df86762ba83f2a6197e1ff9bb40ae0f696b9e6`](https://etherscan.io/address/0xc7df86762ba83f2a6197e1ff9bb40ae0f696b9e6) | 300 | — |
| `Asset` | [`0xa342f5d851e866e18ff98f351f2c6637f4478db5`](https://etherscan.io/address/0xa342f5d851e866e18ff98f351f2c6637f4478db5) | 241.01 | — |
| `Land` | [`0x5cc5b05a8a13e3fbdb0bb9fccd98d38e50f90c38`](https://etherscan.io/address/0x5cc5b05a8a13e3fbdb0bb9fccd98d38e50f90c38) | 13.889048073562194329 | — |
| `OFTAdapterForSand` | [`0xac531eb26ca1d21b85126de8fb87e80e09002dcf`](https://etherscan.io/address/0xac531eb26ca1d21b85126de8fb87e80e09002dcf) | 0.005559718748018388 | — |
| `Batch-0x7A9fe22691c811ea339D9B73150e6911a5343DcA` | [`0x3ca6a4629c67c6df9890e9cf1a654668c0a53024`](https://etherscan.io/address/0x3ca6a4629c67c6df9890e9cf1a654668c0a53024) | 0 | LAND minter |
| `CatalystMinter` | [`0x4d103f2a660114f7fa0e3d78f13acbcd13672e57`](https://etherscan.io/address/0x4d103f2a660114f7fa0e3d78f13acbcd13672e57) | 0 | SAND super operator |
| `CatalystMinterLegendary220` | [`0x59898541cc8b454e22f81ad21dfa3f51c8a6ec66`](https://etherscan.io/address/0x59898541cc8b454e22f81ad21dfa3f51c8a6ec66) | 0 | SAND super operator |
| `DefaultMinter` | [`0xa5d562c1f5dc561db10796f42b7f6933c5045152`](https://etherscan.io/address/0xa5d562c1f5dc561db10796f42b7f6933c5045152) | 0 | SAND super operator |
| `LandGiveaway_1` | [`0x7c7cd62a9ab6ae50d21b9cad6dae15824bf9a86a`](https://etherscan.io/address/0x7c7cd62a9ab6ae50d21b9cad6dae15824bf9a86a) | 0 | SAND super operator |
| `LandPreSale_4_2_11` | [`0xb11822c35a5ffda4b569e93173cb1fa865d6a666`](https://etherscan.io/address/0xb11822c35a5ffda4b569e93173cb1fa865d6a666) | 0 | SAND super operator |
| `LandPreSale_4_2_12` | [`0xc3ab64924e552646a0fa119dc4ff1b2cd8ab2d84`](https://etherscan.io/address/0xc3ab64924e552646a0fa119dc4ff1b2cd8ab2d84) | 0 | SAND super operator |
| `LandPreSale_4_2_13` | [`0x2e95319eb7c9051225f1c23f4c8f211b3be91b68`](https://etherscan.io/address/0x2e95319eb7c9051225f1c23f4c8f211b3be91b68) | 0 | SAND super operator |
| `LandPreSale_4_2_14` | [`0x6ee6b3524353739191ec12d573bd6c429a23632d`](https://etherscan.io/address/0x6ee6b3524353739191ec12d573bd6c429a23632d) | 0 | SAND super operator |
| `LandPreSale_4_3` | [`0x55b7b8f50e1d45d34981c2f251606e484a3f97fe`](https://etherscan.io/address/0x55b7b8f50e1d45d34981c2f251606e484a3f97fe) | 0 | SAND super operator |
| `LandPreSale_5_16` | [`0xaf93fe4b2da55a723a1bf91ab67f9a09ea1bced2`](https://etherscan.io/address/0xaf93fe4b2da55a723a1bf91ab67f9a09ea1bced2) | 0 | SAND super operator |
| `LandPreSale_5_17` | [`0x089a55baf7052321cbce4bdbf3be568955648d9d`](https://etherscan.io/address/0x089a55baf7052321cbce4bdbf3be568955648d9d) | 0 | SAND super operator |
| `LandPreSale_6_18` | [`0xb9beca40f6e28d27b1b49fd98ad5b2a3bc1d9a6b`](https://etherscan.io/address/0xb9beca40f6e28d27b1b49fd98ad5b2a3bc1d9a6b) | 0 | SAND super operator |
| `LandPreSale_6_bis_18` | [`0xd66e157aa2f4e34c66c4f915c72b8c3dc9e15d39`](https://etherscan.io/address/0xd66e157aa2f4e34c66c4f915c72b8c3dc9e15d39) | 0 | SAND super operator |
| `LandSwap` | [`0x371f4c6fd305c6772bc6224b795b0b46b6b6f8db`](https://etherscan.io/address/0x371f4c6fd305c6772bc6224b795b0b46b6b6f8db) | 0 | LAND minter |
| `LandTunnelV2` | [`0x6ce82874eaf6e7602fd21cf8bbded82705680a99`](https://etherscan.io/address/0x6ce82874eaf6e7602fd21cf8bbded82705680a99) | 0 | LAND minter |
| `NativeMetaTransactionProcessor` | [`0xb48ce889bdfc5164c309d03b9c6126133c85f396`](https://etherscan.io/address/0xb48ce889bdfc5164c309d03b9c6126133c85f396) | 0 | SAND super operator, SAND execution operator |
| `OldAssetSignedAuction` | [`0x5167c6a6e91adeddafcfacd675ba1325fd70dc9a`](https://etherscan.io/address/0x5167c6a6e91adeddafcfacd675ba1325fd70dc9a) | 0 | SAND super operator |
| `OldCatalystMinter` | [`0xc107a1cbc0aacb89ed195b715e85e14d7060d824`](https://etherscan.io/address/0xc107a1cbc0aacb89ed195b715e85e14d7060d824) | 0 | SAND super operator |
| `StarterPackV1` | [`0x628f645a5a6d36fde852b906ef18d38a128ed7d1`](https://etherscan.io/address/0x628f645a5a6d36fde852b906ef18d38a128ed7d1) | 0 | SAND super operator |
| `LandSaleWithETHAndDAI` | [`0x47136343c616c3d6713b3ad4a223deda42839859`](https://etherscan.io/address/0x47136343c616c3d6713b3ad4a223deda42839859) | 0 | SAND super operator |
| `LandSaleWithETHAndDAI` | [`0xd9e0f58486b5728195b28ee8df4273c170d865ed`](https://etherscan.io/address/0xd9e0f58486b5728195b28ee8df4273c170d865ed) | 0 | SAND super operator |
| `EstateSaleWithFee` | [`0x656acfd86be535353f0a08a327368ccf7304e819`](https://etherscan.io/address/0x656acfd86be535353f0a08a327368ccf7304e819) | 0 | SAND super operator |
| `SandboxMinter/CatalystMinter` | [`0xa4e177abead6758567ef78ffc150741187838cac`](https://etherscan.io/address/0xa4e177abead6758567ef78ffc150741187838cac) | 0 | SAND super operator |

## Polygon at [block 99434368](https://polygonscan.com/block/99434368)

Checked 103 addresses. Balances use 18 decimal places and are shown in whole-token units.

| Record | Address | Legacy SAND | Roles |
|---|---|---:|---|
| `OpenSandRewardPool` | [`0xa6e383bda26e4c52a3a3a3463552c42494669abd`](https://polygonscan.com/address/0xa6e383bda26e4c52a3a3a3463552c42494669abd) | 11,194,679.209915752713904187 | — |
| `ERC20RewardPool` | [`0xd3a9caa25393765c05ce9f332b5e33b5e33d8b8f`](https://polygonscan.com/address/0xd3a9caa25393765c05ce9f332b5e33b5e33d8b8f) | 5,375,852.413094952888228886 | — |
| `QUICKSWAP_SAND_MATIC` | [`0x369582d2010b6ed950b571f4101e3bb9b554876f`](https://polygonscan.com/address/0x369582d2010b6ed950b571f4101e3bb9b554876f) | 2,105,259.621001146166119726 | — |
| `PolygonLandWeightedSANDRewardPool` | [`0x4ab071c42c28c4858c4bac171f06b13586b20f30`](https://polygonscan.com/address/0x4ab071c42c28c4858c4bac171f06b13586b20f30) | 142,834.655319210659719852 | — |
| `PolygonSandClaim` | [`0x545967b6ef1efe2b57aaa6353f0593f215fa66b8`](https://polygonscan.com/address/0x545967b6ef1efe2b57aaa6353f0593f215fa66b8) | 62,070.95264256597483524 | — |
| `FAKE_POLYGON_SAND` | [`0xc6d54d2f624bc83815b49d9c2203b1330b841ca0`](https://polygonscan.com/address/0xc6d54d2f624bc83815b49d9c2203b1330b841ca0) | 145.975404479999999999 | — |
| `RaffleCareBears` | [`0x6709660a6237723f278188bcae9e21b21eff8aab`](https://polygonscan.com/address/0x6709660a6237723f278188bcae9e21b21eff8aab) | 33 | — |
| `ERC20SignedClaim_Implementation` | [`0x64aec6e34862656f5c70dda4a9d5aebaae33c1ce`](https://polygonscan.com/address/0x64aec6e34862656f5c70dda4a9d5aebaae33c1ce) | 10 | — |
| `Asset` | [`0xdbc52cd5b8eda1a7bcbabb838ca927d23e3673e5`](https://polygonscan.com/address/0xdbc52cd5b8eda1a7bcbabb838ca927d23e3673e5) | 0.72 | — |
| `PolygonLandTunnelV2` | [`0x21b083e128fa7bcc31214a0c000b56fd4372eea8`](https://polygonscan.com/address/0x21b083e128fa7bcc31214a0c000b56fd4372eea8) | 0 | LAND minter |
| `PolygonLandPreSale_69` | [`0x0fe1b3b8dccec21d4f9cb60d0de32575c439ee58`](https://polygonscan.com/address/0x0fe1b3b8dccec21d4f9cb60d0de32575c439ee58) | 0 | LAND minter |
| `PolygonLandPreSale_72` | [`0xe576894c48e7eee71faaebcec932dff3192de31f`](https://polygonscan.com/address/0xe576894c48e7eee71faaebcec932dff3192de31f) | 0 | LAND minter |
| `PolygonLandPreSale_73` | [`0x3fc9115d44dbbc0896847e0687e259e94301a089`](https://polygonscan.com/address/0x3fc9115d44dbbc0896847e0687e259e94301a089) | 0 | LAND minter |
