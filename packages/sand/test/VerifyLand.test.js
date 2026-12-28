const assert = require('node:assert/strict');
const {ethers} = require('hardhat');

// Simulate a pinned Ethereum snapshot from deployment records without a public RPC.
describe('Read-only LAND verifier', function () {
  let verify, networks, bindAddress;
  before(async function () {
    ({verify, networks, bindAddress} = await import(
      '../scripts/verify-land.mjs'
    ));
  });

  function snapshot(drift) {
    const mainnet = {...networks[0], block: 123};
    const encoded = (a) => ethers.zeroPadValue(a, 32).toLowerCase();
    const record = (pkg, name) =>
      require('../../' + pkg + '/deployments/mainnet/' + name + '.json');
    const slots = new Map(),
      code = new Map();
    for (const [pkg, name, offsets] of [
      ['deploy', 'Land', []],
      ['core', 'LandTunnelV2', [1139]],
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
    const token = record('core', 'Sand');
    code.set(token.address, token.deployedBytecode);
    const tunnel = record('core', 'LandTunnelV2');
    const init = new ethers.Interface(tunnel.abi).decodeFunctionData(
      'initialize',
      tunnel.args[2],
    );
    const peer = require('../../core/deployments/polygon/PolygonLandTunnelV2.json');
    const calls = new Map(
      [
        ['fxRoot()', init._fxRoot],
        ['checkpointManager()', init._checkpointManager],
        ['getTrustedForwarder()', init._trustedForwarder],
        [
          'getMetadataRegistry()',
          record('deploy', 'LandMetadataRegistry').address,
        ],
        ['rootToken()', record('deploy', 'Land').address],
        ['fxChildTunnel()', peer.address],
      ].map(([sig, address]) => [
        ethers.id(sig).slice(0, 10),
        encoded(address),
      ]),
    );
    const minter = '0xaa271e1a' + encoded(tunnel.address).slice(2);
    calls.set(minter, encoded('0x01'));
    let reads = 0;
    return verify(mainnet, networks[1], async (url, method, args) => {
      if (method === 'eth_chainId') return '0x1';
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
      if (method === 'eth_getCode')
        return drift === 'runtime' && args[0] === token.address
          ? '0x'
          : code.get(args[0]);
      assert.equal(method, 'eth_call');
      const {data} = args[0];
      if (drift === 'peer' && data === mainnet.peerSelector)
        return ethers.ZeroHash;
      if (drift === 'permission' && data === minter) return ethers.ZeroHash;
      return calls.get(data) ?? ethers.ZeroHash;
    });
  }

  it('pins reads and rejects changed wiring, permissions, runtime and block identity', async function () {
    assert.equal((await snapshot()).block, 123);
    for (const [drift, reason] of [
      ['upgrade', /implementation changed/],
      ['runtime', /runtime changed/],
      ['peer', /tunnel peer/],
      ['permission', /tunnel isMinter/],
      ['reorg', /block changed/],
    ])
      await assert.rejects(snapshot(drift), reason);
  });
  it('only replaces reviewed zero words', function () {
    assert.throws(
      () => bindAddress(ethers.id('nonzero'), [0], ethers.ZeroAddress),
      /offset mismatch/,
    );
  });
});
