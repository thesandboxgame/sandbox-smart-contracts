const {expect} = require('chai');
const {ethers} = require('hardhat');
const {
  loadFixture,
  time,
  setCode,
} = require('@nomicfoundation/hardhat-network-helpers');
const {
  deployFixture,
  openFixture,
  NOTICE,
  PERIOD,
  LIMIT,
} = require('./fixtures');

describe('SAND programme issuance', function () {
  it('requires an operator for activation, scheduling, execution and budget changes', async function () {
    const {controller, migrator, other, guardian} =
      await loadFixture(deployFixture);
    for (const instance of [migrator, controller]) {
      await expect(
        instance.connect(guardian).unpause(),
      ).to.be.revertedWithCustomError(instance, 'Unauthorized');
      await instance.unpause();
      await expect(
        instance.connect(other).pause(),
      ).to.be.revertedWithCustomError(instance, 'Unauthorized');
    }
    await expect(
      controller.connect(guardian).schedule(1),
    ).to.be.revertedWithCustomError(controller, 'Unauthorized');
    await expect(
      controller.connect(guardian).execute(1),
    ).to.be.revertedWithCustomError(controller, 'Unauthorized');
    await expect(
      controller.connect(guardian).reduceLimit(0),
    ).to.be.revertedWithCustomError(controller, 'Unauthorized');
    await expect(
      controller.connect(other).cancel(1),
    ).to.be.revertedWithCustomError(controller, 'Unauthorized');
  });

  it('enforces the opening time, exact seven-day notice, destination and single execution', async function () {
    const {controller, token, wallet, start} = await loadFixture(deployFixture);
    await controller.unpause();
    await time.setNextBlockTimestamp(start - NOTICE - 1);
    await expect(controller.schedule(10)).to.be.revertedWithCustomError(
      controller,
      'OutsideProgramme',
    );
    await time.setNextBlockTimestamp(start - NOTICE);
    await expect(controller.schedule(10))
      .to.emit(controller, 'Scheduled')
      .withArgs(1, 0, 10, start);
    await expect(controller.schedule(20)).to.be.revertedWithCustomError(
      controller,
      'RequestPending',
    );
    await time.setNextBlockTimestamp(start - 1);
    await expect(controller.execute(1)).to.be.revertedWithCustomError(
      controller,
      'TooEarly',
    );
    await time.setNextBlockTimestamp(start);
    await expect(controller.execute(1))
      .to.emit(controller, 'Issued')
      .withArgs(1, 0, 10)
      .and.to.emit(token, 'Transfer')
      .withArgs(ethers.ZeroAddress, wallet.address, 10);
    expect(await token.balanceOf(wallet.address)).to.equal(10);
    expect(await token.totalIssued()).to.equal(10);
    expect(await token.totalMigrated()).to.equal(0);
    await expect(controller.execute(1)).to.be.revertedWithCustomError(
      controller,
      'UnknownRequest',
    );
    await expect(controller.execute(0)).to.be.revertedWithCustomError(
      controller,
      'UnknownRequest',
    );
    await expect(controller.cancel(0)).to.be.revertedWithCustomError(
      controller,
      'UnknownRequest',
    );
  });

  it('supports independent emergency stops and cancellation while paused', async function () {
    const {controller, guardian, migrator, holder} =
      await loadFixture(openFixture);
    await controller.schedule(100);
    await controller.connect(guardian).pause();
    await time.increase(NOTICE);
    await expect(controller.execute(1)).to.be.revertedWithCustomError(
      controller,
      'EnforcedPause',
    );
    await migrator.connect(holder).swap(1);
    await expect(controller.connect(guardian).cancel(1))
      .to.emit(controller, 'Cancelled')
      .withArgs(1, guardian.address);
    await controller.unpause();
    await controller.schedule(50);
    await expect(controller.execute(1)).to.be.revertedWithCustomError(
      controller,
      'UnknownRequest',
    );
    await expect(controller.cancel(1)).to.be.revertedWithCustomError(
      controller,
      'UnknownRequest',
    );
    await expect(controller.execute(2)).to.be.revertedWithCustomError(
      controller,
      'TooEarly',
    );
    await migrator.connect(guardian).pause();
    await time.increase(NOTICE);
    await controller.execute(2);
    expect(await controller.issued(0)).to.equal(50);
    await expect(
      migrator.connect(holder).swap(1),
    ).to.be.revertedWithCustomError(migrator, 'EnforcedPause');
  });

  it('enforces the aggregate period limit regardless of swaps and economic burns', async function () {
    const {controller, token, migrator, wallet, holder} =
      await loadFixture(openFixture);
    await expect(controller.schedule(0)).to.be.revertedWithCustomError(
      controller,
      'ZeroAmount',
    );
    await expect(
      controller.schedule(ethers.MaxUint256),
    ).to.be.revertedWithCustomError(controller, 'LimitExceeded');
    await controller.schedule(LIMIT - 1n);
    await time.increase(NOTICE);
    await controller.execute(1);
    await token.connect(wallet).burn(LIMIT - 1n);
    await migrator.connect(holder).swap(LIMIT);
    await expect(controller.schedule(2)).to.be.revertedWithCustomError(
      controller,
      'LimitExceeded',
    );
    await controller.schedule(1);
    await time.increase(NOTICE);
    await controller.execute(2);
    expect(await controller.issued(0)).to.equal(LIMIT);
    await expect(controller.schedule(1)).to.be.revertedWithCustomError(
      controller,
      'LimitExceeded',
    );
  });

  it('rechecks reductions after scheduling, including a permanent reduction to zero', async function () {
    const {controller, migrator, holder} = await loadFixture(openFixture);
    await controller.schedule(LIMIT);
    await expect(controller.reduceLimit(50))
      .to.emit(controller, 'LimitReduced')
      .withArgs(LIMIT, 50);
    await expect(controller.reduceLimit(51)).to.be.revertedWithCustomError(
      controller,
      'InvalidReduction',
    );
    await time.increase(NOTICE);
    await expect(controller.execute(1)).to.be.revertedWithCustomError(
      controller,
      'LimitExceeded',
    );
    await controller.cancel(1);
    await controller.schedule(50);
    await time.increase(NOTICE);
    await controller.execute(2);
    await controller.reduceLimit(0);
    await time.increase(PERIOD);
    await expect(controller.schedule(1)).to.be.revertedWithCustomError(
      controller,
      'LimitExceeded',
    );
    await migrator.connect(holder).swap(10);
  });

  it('expires stale requests and never carries an unused budget forward', async function () {
    const {controller, start} = await loadFixture(openFixture);
    await controller.schedule(LIMIT);
    await time.setNextBlockTimestamp(start + PERIOD);
    await expect(controller.execute(1)).to.be.revertedWithCustomError(
      controller,
      'RequestExpired',
    );
    await controller.cancel(1);
    await expect(controller.schedule(LIMIT + 1n)).to.be.revertedWithCustomError(
      controller,
      'LimitExceeded',
    );
    await time.setNextBlockTimestamp(start + 2 * PERIOD - NOTICE);
    await expect(controller.schedule(LIMIT))
      .to.emit(controller, 'Scheduled')
      .withArgs(2, 2, LIMIT, start + 2 * PERIOD);
    await time.setNextBlockTimestamp(start + 2 * PERIOD);
    await controller.execute(2);
    expect(await controller.issued(0)).to.equal(0);
    expect(await controller.issued(1)).to.equal(0);
    expect(await controller.issued(2)).to.equal(LIMIT);
  });

  it('preserves the pending instruction and unused budget on a failed delivery', async function () {
    const {token, controller} = await loadFixture(openFixture);
    await controller.schedule(100);
    await time.increase(NOTICE);
    await setCode(token.target, '0x600060005260206000f3');
    await expect(controller.execute(1)).to.be.revertedWithCustomError(
      controller,
      'MintFailed',
    );
    expect((await controller.pending()).id).to.equal(1);
    expect(await controller.issued(0)).to.equal(0);
  });

  it('caps three full programme years and preserves migration after expiry', async function () {
    const {token, controller, migrator, holder, start, legacy, wallet} =
      await loadFixture(openFixture);
    const baseline = await legacy.totalSupply();
    let migrated = 0n,
      burned = 0n;
    for (let i = 0; i < 36; i++) {
      await time.setNextBlockTimestamp(start + i * PERIOD + 1);
      await controller.schedule(LIMIT);
      await time.increase(NOTICE);
      await controller.execute(i + 1);
      const issued = BigInt(i + 1) * LIMIT;
      expect(await token.totalIssued()).to.equal(issued);
      expect(await controller.issued(i)).to.equal(LIMIT);
      // Deterministic varying amounts exercise both supply ledgers across boundaries.
      const amount = (BigInt(ethers.id('swap' + i)) % LIMIT) + 1n;
      await migrator.connect(holder).swap(amount);
      migrated += amount;
      const burn = BigInt(ethers.id('burn' + i)) % LIMIT;
      await token.connect(wallet).burn(burn);
      burned += burn;
      expect(await token.totalMigrated()).to.equal(migrated);
      expect(await token.totalBurned()).to.equal(burned);
      expect(
        (await token.totalSupply()) + (await legacy.totalSupply()),
      ).to.equal(baseline + issued - burned);
    }
    expect(await token.totalIssued()).to.equal(ethers.parseEther('270000000'));
    await time.setNextBlockTimestamp(start + 36 * PERIOD - NOTICE);
    await expect(controller.schedule(1)).to.be.revertedWithCustomError(
      controller,
      'OutsideProgramme',
    );
    await time.increase(100 * PERIOD);
    await expect(controller.schedule(1)).to.be.revertedWithCustomError(
      controller,
      'OutsideProgramme',
    );
    await migrator.connect(holder).swap(1);
    expect(await token.totalMigrated()).to.equal(migrated + 1n);
  });
  it('keeps the original clock and request when the guardian pauses across readiness', async function () {
    const {controller, guardian} = await loadFixture(openFixture);
    await controller.connect(guardian).pause();
    await expect(controller.schedule(10)).to.be.revertedWithCustomError(
      controller,
      'EnforcedPause',
    );
    await controller.unpause();
    await controller.schedule(10);
    const request = await controller.pending();
    await controller.connect(guardian).pause();
    await time.increaseTo(request.readyAt);
    await controller.unpause();
    expect(await controller.pending()).to.deep.equal(request);
    await controller.execute(request.id);
    expect(await controller.issued(0)).to.equal(10);
  });

  it('expires across a pause and requires fresh notice, even after a paused reduction', async function () {
    const {controller, start} = await loadFixture(openFixture);
    await controller.schedule(10);
    await controller.pause();
    await time.increaseTo(start + PERIOD);
    await controller.unpause();
    await expect(controller.execute(1)).to.be.revertedWithCustomError(
      controller,
      'RequestExpired',
    );
    await controller.pause();
    await controller.cancel(1);
    await controller.reduceLimit(5);
    await controller.unpause();
    await expect(controller.schedule(10)).to.be.revertedWithCustomError(
      controller,
      'LimitExceeded',
    );
    await controller.schedule(5);
    await expect(controller.execute(2)).to.be.revertedWithCustomError(
      controller,
      'TooEarly',
    );
    await time.increase(NOTICE);
    await controller.execute(2);
    expect(await controller.issued(1)).to.equal(5);
  });

  it('counts earlier issuance when the limit is lowered during notice', async function () {
    const {controller, start} = await loadFixture(openFixture);
    await controller.schedule(40);
    await time.increase(NOTICE);
    await controller.execute(1);
    await controller.schedule(30);
    const request = await controller.pending();
    await controller.reduceLimit(60);
    await expect(controller.reduceLimit(60)).to.be.revertedWithCustomError(
      controller,
      'InvalidReduction',
    );
    await time.increase(NOTICE);
    await expect(controller.execute(2)).to.be.revertedWithCustomError(
      controller,
      'LimitExceeded',
    );
    expect(await controller.pending()).to.deep.equal(request);
    expect(await controller.issued(0)).to.equal(40);
    await controller.cancel(2);
    await controller.schedule(20);
    await time.increase(NOTICE);
    await controller.execute(3);
    await controller.reduceLimit(15);
    expect(await controller.issued(0)).to.equal(60);
    await expect(controller.schedule(1)).to.be.revertedWithCustomError(
      controller,
      'LimitExceeded',
    );
    await time.setNextBlockTimestamp(start + PERIOD - NOTICE);
    await controller.schedule(15);
    await time.setNextBlockTimestamp(start + PERIOD);
    await controller.execute(4);
    expect(await controller.issued(1)).to.equal(15);
  });

  for (const offset of [-1, 0]) {
    it(
      'checks the last request at programme end ' + offset + ' seconds',
      async function () {
        const {controller, start, token} = await loadFixture(openFixture);
        const end = start + 36 * PERIOD;
        await time.setNextBlockTimestamp(end - NOTICE - 1);
        await controller.schedule(LIMIT);
        await time.setNextBlockTimestamp(end + offset);
        if (offset === 0) {
          await expect(controller.execute(1)).to.be.revertedWithCustomError(
            controller,
            'RequestExpired',
          );
          expect(await token.totalIssued()).to.equal(0);
        } else {
          await controller.execute(1);
          expect(await controller.issued(35)).to.equal(LIMIT);
        }
      },
    );
  }

  it('reconciles interleaved operations with an independent budget ledger', async function () {
    const {controller, start, token, guardian} = await loadFixture(openFixture);
    let seed = 217;
    function draw(bound) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % bound;
    }
    const ledger = Array(36).fill(0n);
    let cap = 1000n;
    await controller.reduceLimit(cap);
    for (let i = 0; i < 32; i++) {
      const scheduled = (await time.latest()) + 1;
      const period = Math.floor((scheduled + NOTICE - start) / PERIOD);
      const amount = BigInt(draw(900) + 1);
      const within = ledger[period] + amount <= cap;
      if (!within) {
        await expect(controller.schedule(amount)).to.be.revertedWithCustomError(
          controller,
          'LimitExceeded',
        );
        await time.increase(NOTICE);
      } else {
        await controller.schedule(amount);
        const id = await controller.lastId();
        if (draw(4) === 0) {
          await controller.connect(guardian).cancel(id);
        } else {
          const paused = draw(3) === 0;
          if (paused) await controller.connect(guardian).pause();
          if (draw(3) === 0) {
            cap -= 25n;
            await controller.reduceLimit(cap);
          }
          await time.increase(NOTICE + draw(PERIOD));
          if (paused) await controller.unpause();
          const execution = (await time.latest()) + 1;
          const expired = execution >= start + (period + 1) * PERIOD;
          if (expired || ledger[period] + amount > cap) {
            await expect(controller.execute(id)).to.be.revertedWithCustomError(
              controller,
              expired ? 'RequestExpired' : 'LimitExceeded',
            );
            expect((await controller.pending()).id).to.equal(id);
            await controller.cancel(id);
          } else {
            await controller.execute(id);
            ledger[period] += amount;
            await expect(controller.execute(id)).to.be.revertedWithCustomError(
              controller,
              'UnknownRequest',
            );
          }
        }
      }
      expect(await token.totalIssued()).to.equal(
        ledger.reduce((a, b) => a + b),
      );
      expect(await controller.issued(period)).to.equal(ledger[period]);
    }
    expect(await token.totalIssued()).to.be.greaterThan(0);
  });
});
