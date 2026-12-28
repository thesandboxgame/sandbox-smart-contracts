const {expect} = require('chai');
const {ethers} = require('hardhat');
const {loadFixture, time} = require('@nomicfoundation/hardhat-network-helpers');
const polygonRecord = require('../../core/deployments/polygon/PolygonSand.json');
const giveawayRecord = require('../../core/deployments/mainnet/Multi_Giveaway_1.json');
const {deployFixture, openFixture, NOTICE, DAY, DELAY} = require('./fixtures');

describe('Legacy exit rehearsals on recorded creation bytecode', function () {
  it('distinguishes the immutable Polygon operator from mapped grants after an admin handover', async function () {
    const [admin, manager, forwarder, fixedOperator, newAdmin, holder, other] =
      await ethers.getSigners();
    const sand = await new ethers.ContractFactory(
      polygonRecord.abi,
      polygonRecord.bytecode,
      admin,
    ).deploy(
      manager.address,
      forwarder.address,
      admin.address,
      fixedOperator.address,
    );
    const deposit = ethers.AbiCoder.defaultAbiCoder().encode(['uint256'], [20]);
    await sand.connect(manager).deposit(holder.address, deposit);
    await sand.setSuperOperator(fixedOperator.address, true);
    await sand.setSuperOperator(fixedOperator.address, false);
    await sand.changeAdmin(newAdmin.address);
    expect(await sand.getAdmin()).to.equal(newAdmin.address);
    expect(await sand.isSuperOperator(fixedOperator.address)).to.equal(false);
    await expect(
      sand.connect(admin).approveFor(holder.address, other.address, 5),
    ).to.be.reverted;
    await sand
      .connect(fixedOperator)
      .approveFor(holder.address, other.address, 5);
    expect(await sand.allowance(holder.address, other.address)).to.equal(5);
    await sand.connect(holder).approve(other.address, 0);
    await sand.connect(holder).withdraw(20);
    expect(await sand.totalSupply()).to.equal(0);
  });

  it('reconciles Ethereum Multi_Giveaway_1 by beneficiary and campaign root', async function () {
    const {deployer, holder, legacy, other} = await loadFixture(deployFixture);
    const giveaway = await new ethers.ContractFactory(
      giveawayRecord.abi,
      giveawayRecord.bytecode,
      deployer,
    ).deploy(deployer.address);
    const claim = {
      to: other.address,
      erc1155: [],
      erc721: [],
      erc20: {amounts: [10], contractAddresses: [legacy.target]},
      salt: ethers.id('campaign'),
    };
    const claimType = giveaway.interface.getFunction('claimMultipleTokens')
      .inputs[1];
    const leaf = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode([claimType], [claim]),
    );
    const sibling = ethers.id('sibling');
    const root = ethers.keccak256(ethers.concat([leaf, sibling].sort()));
    const deadline = (await time.latest()) + DAY;
    await legacy.connect(holder).transfer(giveaway.target, 20);
    await giveaway.addNewGiveaway(root, deadline);
    await giveaway.addNewGiveaway(leaf, deadline);
    const status = () => giveaway.getClaimedStatus(other.address, [root, leaf]);
    expect(await status()).to.deep.equal([false, false]);
    await giveaway.claimMultipleTokens(root, claim, [sibling]);
    expect(await status()).to.deep.equal([true, false]);
    await expect(
      giveaway.claimMultipleTokens(root, claim, [sibling]),
    ).to.be.revertedWith('DESTINATION_ALREADY_CLAIMED');
    await time.setNextBlockTimestamp(deadline);
    await expect(
      giveaway.claimMultipleTokens(leaf, claim, []),
    ).to.be.revertedWith('CLAIM_PERIOD_IS_OVER');
    expect(await legacy.balanceOf(other.address)).to.equal(10);
    expect(await status()).to.deep.equal([true, false]);
  });

  it('preserves delegated allowances through shared-admin retirement and still permits holder migration', async function () {
    const {legacy, holder, operator, other, migrator, token} =
      await loadFixture(deployFixture);
    expect(await legacy.getAdmin()).to.equal(await legacy.getExecutionAdmin());
    await legacy.setSuperOperator(operator.address, true);
    await legacy.setExecutionOperator(operator.address, true);
    await legacy
      .connect(operator)
      .approveFor(holder.address, other.address, 50);
    await legacy.setExecutionOperator(operator.address, false);
    expect(await legacy.isSuperOperator(operator.address)).to.equal(true);
    await legacy.setSuperOperator(operator.address, false);
    expect(await legacy.isExecutionOperator(operator.address)).to.equal(false);
    expect(await legacy.isSuperOperator(operator.address)).to.equal(false);
    expect(await legacy.allowance(holder.address, other.address)).to.equal(50);
    await legacy.connect(holder).approve(other.address, 0);
    expect(await legacy.allowance(holder.address, other.address)).to.equal(0);
    await migrator.unpause();
    await legacy.connect(holder).approve(migrator.target, 20);
    await migrator.connect(holder).swap(20);
    expect(await token.balanceOf(holder.address)).to.equal(20);
  });

  it('restores a finite approval on insufficient balance and preserves both supply identities', async function () {
    const {legacy, holder, other, token, migrator, controller, wallet} =
      await loadFixture(openFixture);
    const baseline = await legacy.totalSupply();
    let independentBurns = 0n;
    async function reconcile() {
      const supply = await token.totalSupply();
      const net = (await token.totalIssued()) - (await token.totalBurned());
      expect(supply).to.equal((await token.totalMigrated()) + net);
      expect(supply + (await legacy.totalSupply())).to.equal(
        baseline + net - independentBurns,
      );
    }
    await legacy.connect(holder).transfer(other.address, 100);
    await legacy.connect(other).approve(migrator.target, 101);
    await expect(migrator.connect(other).swap(101)).to.be.revertedWith(
      'Not enough funds',
    );
    expect(await legacy.allowance(other.address, migrator.target)).to.equal(
      101,
    );
    await reconcile();
    await migrator.connect(other).swap(80);
    expect(await legacy.allowance(other.address, migrator.target)).to.equal(21);
    await reconcile();
    await legacy.connect(other).burn(10);
    independentBurns += 10n;
    await reconcile();
    await migrator.connect(holder).swap(25);
    expect(await legacy.allowance(holder.address, migrator.target)).to.equal(
      ethers.MaxUint256,
    );
    await reconcile();
    await controller.schedule(1000);
    await time.increase(NOTICE);
    await controller.execute(1);
    await reconcile();
    await token.connect(wallet).burn(120);
    await reconcile();
    await token.connect(other).burn(20);
    await reconcile();
  });

  it('lets a contract wallet batch its own approval and swap without a permit', async function () {
    const {legacy, holder, token, migrator, timelock} =
      await loadFixture(openFixture);
    await legacy.connect(holder).transfer(timelock.target, 45);
    const calls = [
      [legacy.target, migrator.target],
      [0, 0],
      [
        legacy.interface.encodeFunctionData('approve', [migrator.target, 45]),
        migrator.interface.encodeFunctionData('swap', [45]),
      ],
      ethers.ZeroHash,
      ethers.id('wallet migration'),
    ];
    await timelock.scheduleBatch(...calls, DELAY);
    await time.increase(DELAY);
    await timelock.executeBatch(...calls);
    expect(await token.balanceOf(timelock.target)).to.equal(45);
    expect(await legacy.balanceOf(timelock.target)).to.equal(0);
    expect(await legacy.allowance(timelock.target, migrator.target)).to.equal(
      0,
    );
  });
});
