const assert = require('node:assert/strict');
const {artifacts, ethers} = require('hardhat');
const {
  assertStorageUpgradeSafe,
  assertUpgradeSafe,
  getContractVersion,
  getStorageLayout,
  solcInputOutputDecoder,
  validate,
} = require('@openzeppelin/upgrades-core');
const baseline = require('../storage/Sand.v1.json');

async function layout(name) {
  const {input, output, solcVersion} = await artifacts.getBuildInfo(name);
  const validation = validate(
    output,
    solcInputOutputDecoder(input, output),
    solcVersion,
    input,
  );
  const version = getContractVersion(validation, name);
  assertUpgradeSafe(validation, version, {kind: 'transparent'});
  return getStorageLayout(validation, version);
}

// Compare the actual build with the reviewed layout, including inherited ERC-7201 namespaces.
async function checkUpgrades() {
  const current = await layout('contracts/Sand.sol:Sand');
  const next = await layout(
    'contracts/mocks/SandUpgradeMock.sol:SandUpgradeMock',
  );
  assertStorageUpgradeSafe(baseline, current);
  assertStorageUpgradeSafe(current, next);

  const governance = {};
  for (const name of [
    'TimelockController',
    'ProxyAdmin',
    'TransparentUpgradeableProxy',
  ]) {
    const artifact = require(
      '@openzeppelin/contracts/build/contracts/' + name + '.json',
    );
    governance[name] = {
      creationHash: ethers.keccak256(artifact.bytecode),
      runtimeTemplateHash: ethers.keccak256(artifact.deployedBytecode),
    };
  }
  assert.deepEqual(
    governance,
    require('../storage/governance.v1.json'),
    'Review changed governance artifacts',
  );
  return {
    current,
    governance,
    openzeppelin: require('@openzeppelin/contracts/package.json').version,
  };
}
module.exports = {checkUpgrades};
