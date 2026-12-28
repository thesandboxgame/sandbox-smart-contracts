const assert = require('node:assert/strict');
const {ethers, network} = require('hardhat');
const legacy = require('../../core/deployments/mainnet/Sand.json');

describe('Legacy Ethereum SAND retirement (local deployment)', function () {
  const amount = ethers.parseEther('1');
  let admin,
    executionAdmin,
    holder,
    operator,
    spender,
    newAdmin,
    newExecutionAdmin;
  let sand;

  beforeEach(async function () {
    assert.equal(network.name, 'hardhat');
    assert.equal(network.config.forking?.enabled ?? false, false);
    [
      admin,
      executionAdmin,
      holder,
      operator,
      spender,
      newAdmin,
      newExecutionAdmin,
    ] = await ethers.getSigners();
    const factory = new ethers.ContractFactory(
      legacy.abi,
      legacy.bytecode,
      admin,
    );
    sand = await factory.deploy(
      admin.address,
      executionAdmin.address,
      holder.address,
    );
    await sand.waitForDeployment();
    assert.equal(
      await ethers.provider.getCode(await sand.getAddress()),
      legacy.deployedBytecode,
    );
    // Model an address with both types of authority, as seen in the inventory.
    await sand.setSuperOperator(operator.address, true);
    await sand
      .connect(executionAdmin)
      .setExecutionOperator(operator.address, true);
  });

  async function revokeBoth() {
    await sand.setSuperOperator(operator.address, false);
    await sand
      .connect(executionAdmin)
      .setExecutionOperator(operator.address, false);
    assert.equal(await sand.isSuperOperator(operator.address), false);
    assert.equal(await sand.isExecutionOperator(operator.address), false);
  }

  it('requires separate authorizations for the two revocations', async function () {
    await assert.rejects(
      sand.connect(executionAdmin).setSuperOperator(operator.address, false),
      /only admin/,
    );
    await assert.rejects(
      sand.setExecutionOperator(operator.address, false),
      /only execution admin/,
    );
    await sand.setSuperOperator(operator.address, false);
    assert.equal(await sand.isExecutionOperator(operator.address), true);
    assert.equal(await sand.isSuperOperator(operator.address), false);
  });

  it('leaves grants intact after admin handover and removes the former admins’ control', async function () {
    await sand.changeAdmin(newAdmin.address);
    await sand
      .connect(executionAdmin)
      .changeExecutionAdmin(newExecutionAdmin.address);
    assert.equal(await sand.getAdmin(), newAdmin.address);
    assert.equal(await sand.getExecutionAdmin(), newExecutionAdmin.address);
    assert.equal(await sand.isSuperOperator(operator.address), true);
    assert.equal(await sand.isExecutionOperator(operator.address), true);
    await assert.rejects(
      sand.setSuperOperator(operator.address, false),
      /only admin/,
    );
    await assert.rejects(
      sand
        .connect(executionAdmin)
        .setExecutionOperator(operator.address, false),
      /only execution admin/,
    );
  });

  it('allows both retained admins to re-enable grants after revocation', async function () {
    await revokeBoth();
    await sand.setSuperOperator(operator.address, true);
    await sand
      .connect(executionAdmin)
      .setExecutionOperator(operator.address, true);
    assert.equal(await sand.isSuperOperator(operator.address), true);
    assert.equal(await sand.isExecutionOperator(operator.address), true);
  });

  it('removes privileged access without changing balances or supply', async function () {
    const supply = await sand.totalSupply();
    await revokeBoth();
    const former = sand.connect(operator);
    await assert.rejects(
      former.transferFrom(holder.address, spender.address, amount),
      /Not enough funds allowed/,
    );
    await assert.rejects(
      former.burnFor(holder.address, amount),
      /Not enough funds allowed/,
    );
    await assert.rejects(
      former.approveFor(holder.address, spender.address, amount),
      /!superOperator/,
    );
    await assert.rejects(
      former.addAllowanceIfNeeded(holder.address, spender.address, amount),
      /!superOperator/,
    );
    assert.equal(await sand.balanceOf(holder.address), supply);
    assert.equal(await sand.totalSupply(), supply);
    assert.equal(await sand.allowance(holder.address, spender.address), 0n);
  });

  it('rejects all four execution methods after the execution grant is removed', async function () {
    await sand
      .connect(executionAdmin)
      .setExecutionOperator(operator.address, false);
    assert.equal(await sand.isSuperOperator(operator.address), true);
    const former = sand.connect(operator);
    const args = [holder.address, spender.address, amount, 50000];
    const fees = [0, 0, spender.address];
    const denied = /only execution operators/;
    await assert.rejects(
      former.executeWithSpecificGas(spender.address, 50000, '0x'),
      denied,
    );
    await assert.rejects(
      former.approveAndExecuteWithSpecificGas(...args, '0x'),
      denied,
    );
    await assert.rejects(
      former.approveAndExecuteWithSpecificGasAndChargeForIt(
        ...args,
        ...fees,
        '0x',
      ),
      denied,
    );
    await assert.rejects(
      former.transferAndChargeForGas(...args, ...fees),
      denied,
    );
  });

  it('preserves ordinary approvals until the holder changes them', async function () {
    await sand.connect(holder).approve(operator.address, amount);
    await revokeBoth();
    assert.equal(
      await sand.allowance(holder.address, operator.address),
      amount,
    );
    await sand.connect(holder).approve(operator.address, 0);
    assert.equal(await sand.allowance(holder.address, operator.address), 0n);
  });

  it('keeps transfers and an exact, single-use migration burn available without privileges', async function () {
    await revokeBoth();
    const supply = await sand.totalSupply();
    await sand.connect(holder).transfer(spender.address, amount);
    assert.equal(await sand.balanceOf(spender.address), amount);
    await sand.connect(holder).approve(spender.address, amount);
    const approved = sand.connect(spender);
    await assert.rejects(
      approved.burnFor(holder.address, amount + 1n),
      /Not enough funds allowed/,
    );
    const receipt = await (
      await approved.burnFor(holder.address, amount)
    ).wait();
    const burn = receipt.logs.find((log) => log.eventName === 'Transfer');
    assert.deepEqual(
      [...burn.args],
      [holder.address, ethers.ZeroAddress, amount],
    );
    assert.equal(await sand.totalSupply(), supply - amount);
    assert.equal(await sand.balanceOf(holder.address), supply - 2n * amount);
    assert.equal(await sand.allowance(holder.address, spender.address), 0n);
    await assert.rejects(
      approved.burnFor(holder.address, amount),
      /Not enough funds allowed/,
    );
  });
});
