const {expect} = require('chai');
const {ethers} = require('hardhat');
const {
  loadFixture,
  time,
  setCode,
} = require('@nomicfoundation/hardhat-network-helpers');
const {deployFixture, openFixture, DAY, DELAY, NOTICE} = require('./fixtures');

async function signPermit(
  token,
  owner,
  spender,
  value,
  nonce,
  deadline,
  overrides = {},
) {
  const domain = {
    name: 'SAND',
    version: '1',
    chainId: (await ethers.provider.getNetwork()).chainId,
    verifyingContract: token.target,
    ...overrides,
  };
  const types = {
    Permit: [
      'address owner',
      'address spender',
      'uint256 value',
      'uint256 nonce',
      'uint256 deadline',
    ].map((field) => {
      const [type, name] = field.split(' ');
      return {type, name};
    }),
  };
  const permit = {
    owner: owner.address,
    spender: spender.address,
    value,
    nonce,
    deadline,
  };
  const {v, r, s} = ethers.Signature.from(
    await owner.signTypedData(domain, types, permit),
  );
  return [owner.address, spender.address, value, deadline, v, r, s];
}

describe('SAND proxy and token', function () {
  it('initializes without supply and binds two distinct, closed authorities to the proxy', async function () {
    const {
      token,
      implementation,
      migrator,
      controller,
      legacy,
      wallet,
      operator,
      guardian,
      args,
    } = await loadFixture(deployFixture);
    expect(await token.name()).to.equal('SAND');
    expect(await token.symbol()).to.equal('SAND');
    expect(await token.decimals()).to.equal(18);
    expect(await token.totalSupply()).to.equal(0);
    expect(await token.programmeWallet()).to.equal(wallet.address);
    expect(await migrator.LEGACY()).to.equal(legacy.target);
    for (const authority of [migrator, controller]) {
      expect(await authority.SAND()).to.equal(token.target);
      expect(await authority.OPERATOR()).to.equal(operator.address);
      expect(await authority.GUARDIAN()).to.equal(guardian.address);
      expect(await authority.paused()).to.equal(true);
    }
    for (const target of [implementation, token]) {
      await expect(target.initialize(...args)).to.be.revertedWithCustomError(
        target,
        'InvalidInitialization',
      );
    }
    await expect(migrator.swap(1)).to.be.revertedWithCustomError(
      migrator,
      'EnforcedPause',
    );
    await expect(controller.schedule(1)).to.be.revertedWithCustomError(
      controller,
      'EnforcedPause',
    );
  });

  it('rejects invalid initial configuration atomically', async function () {
    const {
      proxyFactory,
      implementation,
      timelock,
      args,
      holder,
      migrator,
      controller,
    } = await loadFixture(deployFixture);
    const deployer = proxyFactory.runner;
    const rejected = [
      ...[1, 2, 3].flatMap((index) =>
        ['proxy', 'legacy', 'migrator', 'controller'].map((system) => [
          index,
          system,
          implementation,
          index === 3 ? 'InvalidWallet' : 'InvalidOperationalAddress',
        ]),
      ),
      [0, implementation.target, migrator, 'InvalidLegacyToken'],
      [0, holder.address, migrator, 'InvalidLegacyToken'],
      [1, ethers.ZeroAddress, migrator, 'InvalidRoles'],
      [2, args[1], migrator, 'InvalidRoles'],
      [2, ethers.ZeroAddress, migrator, 'InvalidRoles'],
      [3, ethers.ZeroAddress, implementation, 'InvalidWallet'],
      [4, 1, controller, 'InvalidStart'],
      [4, ethers.MaxUint256, controller, 'InvalidStart'],
    ];
    for (const [index, value, contract, error] of rejected) {
      const proxy = ethers.getCreateAddress({
        from: deployer.address,
        nonce: await deployer.getNonce(),
      });
      const system = {
        proxy,
        legacy: args[0],
        migrator: ethers.getCreateAddress({from: proxy, nonce: 1}),
        controller: ethers.getCreateAddress({from: proxy, nonce: 2}),
      };
      const badArgs = [...args];
      badArgs[index] = system[value] ?? value;
      const data = implementation.interface.encodeFunctionData(
        'initialize',
        badArgs,
      );
      await expect(
        proxyFactory.deploy(implementation.target, timelock.target, data),
      ).to.be.revertedWithCustomError(contract, error);
    }
  });

  it('grants no direct mint path to any wallet or legacy operator APIs', async function () {
    const {token, deployer, operator, guardian, governance, wallet} =
      await loadFixture(deployFixture);
    for (const caller of [deployer, operator, guardian, governance, wallet]) {
      await expect(
        token.connect(caller).mintForMigration(caller.address, 1),
      ).to.be.revertedWithCustomError(token, 'UnauthorizedMinter');
      await expect(
        token.connect(caller).mintForProgramme(1),
      ).to.be.revertedWithCustomError(token, 'UnauthorizedMinter');
    }
    for (const name of [
      'mint',
      'approveAndCall',
      'paidCall',
      'setSuperOperator',
      'executeWithSpecificGas',
      'burnFor',
      'burnFrom',
      'pause',
    ]) {
      expect(token.interface.hasFunction(name)).to.equal(false);
    }
  });

  it('allows ordinary approvals, transfers and holder burns independently of operational pauses', async function () {
    const {token, migrator, controller, holder, guardian, other} =
      await loadFixture(openFixture);
    await migrator.connect(holder).swap(100);
    await migrator.connect(guardian).pause();
    await controller.connect(guardian).pause();
    await token.connect(holder).approve(other.address, 10);
    await token.connect(other).transferFrom(holder.address, other.address, 10);
    await token.connect(holder).transfer(other.address, 1);
    await expect(token.connect(other).burn(11))
      .to.emit(token, 'Transfer')
      .withArgs(other.address, ethers.ZeroAddress, 11);
    await expect(token.connect(other).burn(1)).to.be.revertedWithCustomError(
      token,
      'ERC20InsufficientBalance',
    );
    await expect(token.connect(holder).burn(0)).to.be.revertedWithCustomError(
      token,
      'ZeroBurn',
    );
    expect(await token.totalBurned()).to.equal(11);
    expect(await token.totalMigrated()).to.equal(100);
    expect(await token.totalSupply()).to.equal(89);
  });

  it('binds permit to domain, deadline and nonce, supports relaying and rejects replay', async function () {
    const {token, holder, other} = await loadFixture(openFixture);
    const deadline = (await time.latest()) + DAY;
    const sign = (domain) =>
      signPermit(token, holder, other, 123n, 0, deadline, domain);
    const submit = (args) => token.permit(...args);
    for (const change of [{chainId: 1}, {verifyingContract: other.address}]) {
      await expect(submit(await sign(change))).to.be.revertedWithCustomError(
        token,
        'ERC2612InvalidSigner',
      );
    }
    const sig = await sign();
    await submit(sig);
    expect(await token.nonces(holder.address)).to.equal(1);
    expect(await token.allowance(holder.address, other.address)).to.equal(123);
    await expect(submit(sig)).to.be.revertedWithCustomError(
      token,
      'ERC2612InvalidSigner',
    );
    await time.increaseTo(deadline + 1);
    await expect(submit(sig)).to.be.revertedWithCustomError(
      token,
      'ERC2612ExpiredSignature',
    );
  });

  it('supports permit spending at the deadline while both authorities are paused', async function () {
    const {token, holder, other, migrator, controller} =
      await loadFixture(openFixture);
    await migrator.connect(holder).swap(100);
    await migrator.pause();
    await controller.pause();
    const deadline = (await time.latest()) + DAY;
    const signature = await signPermit(token, holder, other, 50n, 0, deadline);
    await time.setNextBlockTimestamp(deadline);
    await token.permit(...signature);
    const spender = token.connect(other);
    await expect(
      spender.transferFrom(holder.address, other.address, 51),
    ).to.be.revertedWithCustomError(token, 'ERC20InsufficientAllowance');
    expect(await token.allowance(holder.address, other.address)).to.equal(50);
    await spender.transferFrom(holder.address, other.address, 40);
    expect(await token.allowance(holder.address, other.address)).to.equal(10);
    await token.connect(holder).approve(other.address, ethers.MaxUint256);
    await spender.transferFrom(holder.address, other.address, 5);
    expect(await token.allowance(holder.address, other.address)).to.equal(
      ethers.MaxUint256,
    );
    await token.connect(holder).approve(other.address, 0);
    expect(await token.allowance(holder.address, other.address)).to.equal(0);
    await expect(
      token.connect(holder).approve(ethers.ZeroAddress, 1),
    ).to.be.revertedWithCustomError(token, 'ERC20InvalidSpender');
  });
});

describe('Proxy governance', function () {
  async function checkRoles({
    admin,
    timelock,
    governance,
    deployer,
    operator,
    guardian,
    wallet,
    holder,
    other,
  }) {
    expect(await admin.owner()).to.equal(timelock.target);
    expect(await timelock.getMinDelay()).to.equal(DELAY);
    const roles = [
      await timelock.DEFAULT_ADMIN_ROLE(),
      await timelock.PROPOSER_ROLE(),
      await timelock.EXECUTOR_ROLE(),
      await timelock.CANCELLER_ROLE(),
    ];
    for (const role of roles) {
      const selected =
        role === ethers.ZeroHash ? timelock.target : governance.address;
      for (const addr of [
        timelock.target,
        governance.address,
        deployer.address,
        operator.address,
        guardian.address,
        wallet.address,
        holder.address,
        other.address,
        ethers.ZeroAddress,
      ]) {
        expect(await timelock.hasRole(role, addr)).to.equal(addr === selected);
      }
    }
  }

  it('requires timelocked self-administration and honors cancellation', async function () {
    const f = await loadFixture(deployFixture);
    const {timelock, guardian} = f;
    await checkRoles(f);
    await expect(timelock.updateDelay(1)).to.be.revertedWithCustomError(
      timelock,
      'TimelockUnauthorizedCaller',
    );
    const data = timelock.interface.encodeFunctionData('updateDelay', [
      DELAY + DAY,
    ]);
    const op = [
      timelock.target,
      0,
      data,
      ethers.ZeroHash,
      ethers.id('delay rehearsal'),
    ];
    const id = await timelock.hashOperation(...op);
    await timelock.schedule(...op, DELAY);
    await expect(
      timelock.connect(guardian).cancel(id),
    ).to.be.revertedWithCustomError(
      timelock,
      'AccessControlUnauthorizedAccount',
    );
    await timelock.cancel(id);
    await time.increase(DELAY);
    await expect(timelock.execute(...op)).to.be.revertedWithCustomError(
      timelock,
      'TimelockUnexpectedOperationState',
    );
    await checkRoles(f);
  });

  it('preserves token state and outstanding permits across a delayed append-only upgrade', async function () {
    const f = await loadFixture(openFixture);
    const {
      token,
      proxy,
      admin,
      timelock,
      implementation,
      holder,
      other,
      controller,
      migrator,
      wallet,
      args,
    } = f;
    const slot = BigInt(ethers.id('eip1967.proxy.implementation')) - 1n;
    const current = async () =>
      ethers.getAddress(
        ethers.dataSlice(
          await ethers.provider.getStorage(token.target, slot),
          12,
        ),
      );
    expect(await current()).to.equal(implementation.target);
    await checkRoles(f);
    await migrator.connect(holder).swap(111);
    await token.connect(holder).burn(3);
    await controller.schedule(21);
    await time.increase(NOTICE);
    await controller.execute(1);
    const deadline = (await time.latest()) + DELAY + DAY;
    const domain = await token.DOMAIN_SEPARATOR();
    const spent = await signPermit(token, holder, other, 32n, 0, deadline);
    await token.permit(...spent);
    const outstanding = await signPermit(
      token,
      holder,
      other,
      39n,
      1,
      deadline,
    );
    const next = await ethers.deployContract('SandUpgradeMock');
    const init = next.interface.encodeFunctionData('initializeV2', [91]);
    await expect(
      admin.upgradeAndCall(token.target, next.target, init),
    ).to.be.revertedWithCustomError(admin, 'OwnableUnauthorizedAccount');
    const data = admin.interface.encodeFunctionData('upgradeAndCall', [
      token.target,
      next.target,
      init,
    ]);
    const op = [
      admin.target,
      0,
      data,
      ethers.ZeroHash,
      ethers.id('upgrade rehearsal'),
    ];
    await expect(
      timelock.connect(other).schedule(...op, DELAY),
    ).to.be.revertedWithCustomError(
      timelock,
      'AccessControlUnauthorizedAccount',
    );
    await expect(
      timelock.schedule(...op, DELAY - 1),
    ).to.be.revertedWithCustomError(timelock, 'TimelockInsufficientDelay');
    await timelock.schedule(...op, DELAY);
    const ready = await timelock.getTimestamp(
      await timelock.hashOperation(...op),
    );
    await time.setNextBlockTimestamp(ready - 1n);
    await expect(timelock.execute(...op)).to.be.revertedWithCustomError(
      timelock,
      'TimelockUnexpectedOperationState',
    );
    await time.setNextBlockTimestamp(ready);
    await expect(timelock.execute(...op))
      .to.emit(proxy, 'Upgraded')
      .withArgs(next.target);
    expect(await current()).to.equal(next.target);
    await checkRoles(f);
    const upgraded = next.attach(token.target);
    expect(await upgraded.marker()).to.equal(91);
    await expect(upgraded.initializeV2(0)).to.be.revertedWithCustomError(
      token,
      'InvalidInitialization',
    );
    await expect(token.initialize(...args)).to.be.revertedWithCustomError(
      token,
      'InvalidInitialization',
    );
    expect(await token.balanceOf(holder.address)).to.equal(108);
    expect(await token.balanceOf(wallet.address)).to.equal(21);
    expect(await token.allowance(holder.address, other.address)).to.equal(32);
    expect(await token.totalSupply()).to.equal(129);
    expect(await token.totalMigrated()).to.equal(111);
    expect(await token.totalIssued()).to.equal(21);
    expect(await token.totalBurned()).to.equal(3);
    expect(await token.migrator()).to.equal(migrator.target);
    expect(await token.mintController()).to.equal(controller.target);
    expect(await token.programmeWallet()).to.equal(wallet.address);
    expect(await token.DOMAIN_SEPARATOR()).to.equal(domain);
    expect(await token.nonces(holder.address)).to.equal(1);
    await expect(token.permit(...spent)).to.be.revertedWithCustomError(
      token,
      'ERC2612InvalidSigner',
    );
    await token.permit(...outstanding);
    expect(await token.nonces(holder.address)).to.equal(2);
    expect(await token.allowance(holder.address, other.address)).to.equal(39);
    await migrator.connect(holder).swap(1);
  });
});

describe('One-way migration using original SAND bytecode', function () {
  it('uses the caller’s exact allowance and cannot reuse a burn', async function () {
    const {legacy, holder, migrator, token, other} =
      await loadFixture(openFixture);
    const before = await legacy.totalSupply();
    await legacy.connect(holder).approve(migrator.target, 100);
    await expect(
      migrator.connect(holder).swap(0),
    ).to.be.revertedWithCustomError(migrator, 'ZeroAmount');
    await expect(migrator.connect(other).swap(1)).to.be.revertedWith(
      'Not enough funds allowed',
    );
    await expect(migrator.connect(holder).swap(101)).to.be.revertedWith(
      'Not enough funds allowed',
    );
    await expect(migrator.connect(holder).swap(40))
      .to.emit(migrator, 'Migrated')
      .withArgs(holder.address, 40)
      .and.to.emit(legacy, 'Transfer')
      .withArgs(holder.address, ethers.ZeroAddress, 40)
      .and.to.emit(token, 'Transfer')
      .withArgs(ethers.ZeroAddress, holder.address, 40);
    await migrator.connect(holder).swap(60);
    expect(await legacy.allowance(holder.address, migrator.target)).to.equal(0);
    await expect(migrator.connect(holder).swap(1)).to.be.revertedWith(
      'Not enough funds allowed',
    );
    expect(await legacy.totalSupply()).to.equal(before - 100n);
    expect(await token.balanceOf(holder.address)).to.equal(100);
    expect(await token.totalIssued()).to.equal(0);
  });

  it('does not credit independent burns or unsolicited legacy transfers', async function () {
    const {legacy, holder, migrator, token} = await loadFixture(openFixture);
    const initial = await legacy.totalSupply();
    await legacy.connect(holder).burn(5);
    await legacy.connect(holder).transfer(migrator.target, 10);
    expect(await token.totalSupply()).to.equal(0);
    await migrator.connect(holder).swap(initial - 15n);
    expect(await token.totalMigrated()).to.equal(initial - 15n);
    expect(await legacy.balanceOf(migrator.target)).to.equal(10);
  });

  it('rolls back supply, balances and allowance when delivery fails', async function () {
    const {legacy, holder, migrator, token} = await loadFixture(openFixture);
    const initial = await legacy.totalSupply();
    await legacy.connect(holder).approve(migrator.target, 10);
    // In-memory fault injection only. Return ABI false in place of the token proxy.
    await setCode(token.target, '0x600060005260206000f3');
    await expect(
      migrator.connect(holder).swap(10),
    ).to.be.revertedWithCustomError(migrator, 'MintFailed');
    expect(await legacy.totalSupply()).to.equal(initial);
    expect(await legacy.balanceOf(holder.address)).to.equal(initial);
    expect(await legacy.allowance(holder.address, migrator.target)).to.equal(
      10,
    );
  });

  it('rejects nested swaps during a legacy burn', async function () {
    const {legacy, migrator, holder, token} = await loadFixture(openFixture);
    const callback = await ethers.deployContract('LegacyCallbackMock');
    await setCode(
      legacy.target,
      await ethers.provider.getCode(callback.target),
    );
    await expect(
      migrator.connect(holder).swap(10),
    ).to.be.revertedWithCustomError(migrator, 'ReentrancyGuardReentrantCall');
    expect(await token.totalSupply()).to.equal(0);
  });

  it('rejects a false legacy response without issuing tokens', async function () {
    const {legacy, holder, migrator, token} = await loadFixture(openFixture);
    await setCode(legacy.target, '0x600060005260206000f3');
    await expect(
      migrator.connect(holder).swap(10),
    ).to.be.revertedWithCustomError(migrator, 'BurnFailed');
    expect(await token.totalMigrated()).to.equal(0);
  });
});
