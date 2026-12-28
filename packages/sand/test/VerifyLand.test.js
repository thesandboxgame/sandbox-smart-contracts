const assert = require('node:assert/strict');
const {ethers} = require('hardhat');

// Simulate pinned snapshots from deployment records without a public RPC.
describe('Read-only LAND verifier', function () {
  let verify, networks, bindAddress;
  before(async function () {
    ({verify, networks, bindAddress} = await import(
      '../scripts/verify-land.mjs'
    ));
  });

  async function snapshot(network, drift) {
    const net = {...networks.find((n) => n.name === network), block: 123};
    const other = networks.find((n) => n.name !== network);
    const polygon = network === 'polygon';
    const encoded = (a) => ethers.zeroPadValue(a, 32).toLowerCase();
    const record = (pkg, name, chain = network) =>
      require(`../../${pkg}/deployments/${chain}/${name}.json`);
    const slots = new Map(),
      code = new Map();
    for (const [pkg, name, offsets] of [
      ['deploy', net.prefix + 'Land', []],
      ['core', net.prefix + 'LandTunnelV2', [1139]],
      ['deploy', 'LandMetadataRegistry', [274, 374, 518, 606, 647, 777]],
    ]) {
      const proxy = record(pkg, name + '_Proxy');
      const impl = record(pkg, name + '_Implementation');
      slots.set(proxy.address, encoded(impl.address));
      code.set(impl.address, impl.deployedBytecode);
      code.set(
        proxy.address,
        bindAddress(proxy.deployedBytecode, offsets, proxy.args[1]),
      );
    }
    const token = record('core', net.prefix + 'Sand');
    const land = record('deploy', net.prefix + 'Land').address;
    const tunnel = record('core', net.prefix + 'LandTunnelV2');
    const init = new ethers.Interface(tunnel.abi).decodeFunctionData(
      'initialize',
      tunnel.args[2],
    );
    const peer = record('core', other.prefix + 'LandTunnelV2', other.name);
    const calls = new Map();
    // Different contracts expose the same getter with different return values.
    function getter(to, signature, value, change, arg) {
      const data =
        ethers.id(signature).slice(0, 10) + (arg ? encoded(arg).slice(2) : '');
      const changed = change && drift === change;
      calls.set(
        to + data,
        encoded(changed ? (value === '0x00' ? '0x01' : '0x00') : value),
      );
    }
    if (polygon) {
      // Run the recorded constructor locally, independently of the verifier's immutable offsets.
      const args = [...token.args];
      if (drift === 'runtime') args[3] = ethers.ZeroAddress;
      const factory = new ethers.ContractFactory(token.abi, token.bytecode);
      code.set(
        token.address,
        await ethers.provider.call(await factory.getDeployTransaction(...args)),
      );
      const admin = '0xfD30a48Bc6c56E24B0ebF1B0117d750e2CFf7531';
      getter(tunnel.address, 'fxChild()', init._fxChild, 'endpoint');
      getter(
        land,
        'getTrustedForwarder()',
        init._trustedForwarder,
        'landForwarder',
      );
      getter(
        token.address,
        'childChainManagerProxy()',
        token.args[0],
        'manager',
      );
      getter(token.address, 'owner()', admin, 'owner');
      getter(token.address, 'getAdmin()', admin, 'admin');
      getter(
        token.address,
        'getTrustedForwarder()',
        '0x53E74728531e72fDa9B0CC0975CD0B49278c6032',
        'forwarder',
      );
      getter(
        token.address,
        'isSuperOperator(address)',
        '0x00',
        'operator',
        token.args[3],
      );
    } else {
      code.set(
        token.address,
        drift === 'runtime' ? '0x' : token.deployedBytecode,
      );
      getter(tunnel.address, 'fxRoot()', init._fxRoot);
      getter(tunnel.address, 'checkpointManager()', init._checkpointManager);
    }
    getter(tunnel.address, 'getTrustedForwarder()', init._trustedForwarder);
    getter(
      land,
      'getMetadataRegistry()',
      record('deploy', 'LandMetadataRegistry').address,
    );
    getter(tunnel.address, polygon ? 'childToken()' : 'rootToken()', land);
    getter(
      tunnel.address,
      polygon ? 'fxRootTunnel()' : 'fxChildTunnel()',
      peer.address,
      'peer',
    );
    getter(tunnel.address, 'paused()', '0x00');
    getter(land, 'isMinter(address)', '0x01', 'permission', tunnel.address);
    getter(land, 'isMinter(address)', '0x00', null, token.address);
    getter(land, 'isSuperOperator(address)', '0x00', null, token.address);
    getter(token.address, 'isSuperOperator(address)', '0x00', null, land);
    let reads = 0;
    return verify(net, other, async (url, method, args) => {
      if (method === 'eth_chainId') return polygon ? '0x89' : '0x1';
      if (method === 'eth_getBlockByNumber') {
        assert.equal(args[0], '0x7b');
        return {
          number: '0x7b',
          hash:
            drift === 'reorg' && reads++
              ? ethers.id('fork')
              : ethers.id('original'),
        };
      }
      assert.equal(args.at(-1), '0x7b');
      if (method === 'eth_getStorageAt')
        return drift === 'upgrade' ? ethers.ZeroHash : slots.get(args[0]);
      if (method === 'eth_getCode') return code.get(args[0]);
      assert.equal(method, 'eth_call');
      const {to, data} = args[0];
      assert(calls.has(to + data), `unexpected call to ${to} with ${data}`);
      return calls.get(to + data);
    });
  }

  it('pins Ethereum reads and rejects changed wiring, permissions, runtime and block identity', async function () {
    assert.equal((await snapshot('mainnet')).block, 123);
    for (const [drift, reason] of [
      ['upgrade', /implementation changed/],
      ['runtime', /runtime changed/],
      ['peer', /tunnel peer/],
      ['permission', /tunnel isMinter/],
      ['reorg', /block changed/],
    ])
      await assert.rejects(snapshot('mainnet', drift), reason);
  });

  it('checks the Polygon immutable operator, endpoints and mutable controls', async function () {
    const result = await snapshot('polygon');
    assert.equal(
      result.immutableOperator,
      '0xe75Ce341C98400a45F579e32C95fF49681Fc93fa',
    );
    for (const [drift, reason] of [
      ['runtime', /runtime changed/],
      ['endpoint', /fxChild/],
      ['landForwarder', /LAND trusted forwarder/],
      ['manager', /Polygon SAND child manager/],
      ['owner', /Polygon SAND owner/],
      ['admin', /Polygon SAND admin/],
      ['forwarder', /Polygon SAND trusted forwarder/],
      ['operator', /Polygon SAND operator mapping/],
    ])
      await assert.rejects(snapshot('polygon', drift), reason);
  });

  it('only replaces reviewed zero words', function () {
    assert.throws(
      () => bindAddress(ethers.id('nonzero'), [0], ethers.ZeroAddress),
      /offset mismatch/,
    );
  });
});
