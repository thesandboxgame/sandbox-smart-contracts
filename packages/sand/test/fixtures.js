const {ethers, network} = require('hardhat');
const {time} = require('@nomicfoundation/hardhat-network-helpers');
const {expect} = require('chai');
const legacyRecord = require('../../core/deployments/mainnet/Sand.json');
const proxyRecord = require('@openzeppelin/contracts/build/contracts/TransparentUpgradeableProxy.json');
const adminRecord = require('@openzeppelin/contracts/build/contracts/ProxyAdmin.json');
const timelockRecord = require('@openzeppelin/contracts/build/contracts/TimelockController.json');

const DAY = 86400;
const NOTICE = 7 * DAY;
const DELAY = 14 * DAY;
const PERIOD = (365 * DAY) / 12;
const LIMIT = ethers.parseEther('7500000');

async function deployFixture() {
  expect(network.name).to.equal('hardhat');
  const [deployer, governance, operator, guardian, wallet, holder, other] =
    await ethers.getSigners();
  const legacy = await new ethers.ContractFactory(
    legacyRecord.abi,
    legacyRecord.bytecode,
    deployer,
  ).deploy(deployer.address, deployer.address, holder.address);
  await legacy.waitForDeployment();
  expect(await ethers.provider.getCode(legacy.target)).to.equal(
    legacyRecord.deployedBytecode,
  );

  // The self-administered timelock owns ProxyAdmin. No temporary deployer admin.
  const timelock = await new ethers.ContractFactory(
    timelockRecord.abi,
    timelockRecord.bytecode,
    deployer,
  ).deploy(
    DELAY,
    [governance.address],
    [governance.address],
    ethers.ZeroAddress,
  );
  const implementation = await ethers.deployContract('Sand');
  const start = (await time.latest()) + 90 * DAY;
  const args = [
    legacy.target,
    operator.address,
    guardian.address,
    wallet.address,
    start,
  ];
  const proxyFactory = new ethers.ContractFactory(
    proxyRecord.abi,
    proxyRecord.bytecode,
    deployer,
  );
  const init = implementation.interface.encodeFunctionData('initialize', args);
  const proxy = await proxyFactory.deploy(
    implementation.target,
    timelock.target,
    init,
  );
  await proxy.waitForDeployment();
  const token = implementation.attach(proxy.target);
  const migrator = await ethers.getContractAt(
    'SandMigrator',
    await token.migrator(),
    operator,
  );
  const controller = await ethers.getContractAt(
    'SandMintController',
    await token.mintController(),
    operator,
  );
  const slot = BigInt(ethers.id('eip1967.proxy.admin')) - 1n;
  const adminWord = await ethers.provider.getStorage(token.target, slot);
  const admin = new ethers.Contract(
    ethers.dataSlice(adminWord, 12),
    adminRecord.abi,
    governance,
  );
  return {
    proxy,
    deployer,
    governance,
    operator,
    guardian,
    wallet,
    holder,
    other,
    legacy,
    token,
    implementation,
    timelock: timelock.connect(governance),
    admin,
    proxyFactory,
    migrator,
    controller,
    args,
    start,
  };
}

async function openFixture() {
  const fixture = await deployFixture();
  const {migrator, controller, legacy, holder, start} = fixture;
  await migrator.unpause();
  await controller.unpause();
  await legacy.connect(holder).approve(migrator.target, ethers.MaxUint256);
  await time.increaseTo(start);
  return fixture;
}

module.exports = {
  deployFixture,
  openFixture,
  DAY,
  NOTICE,
  DELAY,
  PERIOD,
  LIMIT,
};
