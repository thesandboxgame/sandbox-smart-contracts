// Read-only. Compare both LAND deployments and their V2 tunnels with the repository.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {Interface} from 'ethers';

const implementationSlot =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

/** Read a hardhat-deploy record by package, network directory and contract name. */
function record(pkg, network, name) {
  const path = new URL(
    `../../${pkg}/deployments/${network}/${name}.json`,
    import.meta.url,
  );
  return JSON.parse(readFileSync(path, 'utf8'));
}

export const networks = [
  {
    name: 'mainnet',
    chain: 1,
    url: process.env.ETH_RPC_URL || 'https://ethereum-rpc.publicnode.com',
    block: process.env.ETH_BLOCK,
    prefix: '',
    tokenSelector: '0x1f2d0065', // rootToken()
    peerSelector: '0x972c4928', // fxChildTunnel()
  },
  {
    name: 'polygon',
    chain: 137,
    url:
      process.env.POLYGON_RPC_URL || 'https://polygon-bor-rpc.publicnode.com',
    block: process.env.POLYGON_BLOCK,
    prefix: 'Polygon',
    tokenSelector: '0xac0007de', // childToken()
    peerSelector: '0x7f1e9cb0', // fxRootTunnel()
  },
];

/** Return the result of a JSON-RPC read, failing on transport or provider errors. */
async function rpc(url, method, params = []) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params}),
    signal: AbortSignal.timeout(30000),
  });
  assert(response.ok, `${method} HTTP ${response.status}`);
  const data = await response.json();
  assert(
    data.result != null,
    `${method} failed: ${data.error?.message ?? 'missing result'}`,
  );
  return data.result;
}

/** Encode an address as a lowercase ABI word for getter arguments and results. */
function word(address) {
  assert.match(address, /^0x[0-9a-f]{40}$/i);
  return address.slice(2).toLowerCase().padStart(64, '0');
}

/** Fill only the reviewed immutable address offsets in these deployment records. */
export function bindAddress(template, offsets, address) {
  let result = template;
  for (const byte of offsets) {
    const index = 2 + 2 * byte;
    assert.equal(
      result.slice(index, index + 64),
      '0'.repeat(64),
      'immutable offset mismatch',
    );
    result = result.slice(0, index) + word(address) + result.slice(index + 64);
  }
  return result;
}

/** Check one network at one block, using the other network's tunnel as the expected peer. */
export async function verify(net, other, read = rpc) {
  const {name, prefix, url} = net;
  assert.equal(Number(await read(url, 'eth_chainId')), net.chain, name);
  const height = net.block ? '0x' + BigInt(net.block).toString(16) : 'latest';
  const {number, hash} = await read(url, 'eth_getBlockByNumber', [
    height,
    false,
  ]);
  assert.match(number, /^0x[0-9a-f]+$/i);
  assert.match(hash, /^0x[0-9a-f]{64}$/i);
  if (net.block)
    assert.equal(BigInt(number), BigInt(net.block), 'wrong block height');
  const summary = {
    network: name,
    block: Number(number),
    hash,
    implementations: {},
  };
  const land = record('deploy', name, prefix + 'Land').address;
  const sand = record('deploy', name, prefix + 'Sand').address;
  if (!prefix)
    assert.equal(
      sand.toLowerCase(),
      '0x3845badade8e6dff049820680d1f14bd3903a5d0',
      'unexpected Ethereum SAND',
    );
  const tunnel = record('core', name, prefix + 'LandTunnelV2').address;
  const peer = record(
    'core',
    other.name,
    other.prefix + 'LandTunnelV2',
  ).address;
  for (const [pkg, contract, offsets] of [
    ['deploy', prefix + 'Land', []],
    ['core', prefix + 'LandTunnelV2', [1139]],
    ['deploy', 'LandMetadataRegistry', [274, 374, 518, 606, 647, 777]],
  ]) {
    const proxy = record(pkg, name, contract + '_Proxy');
    const impl = record(pkg, name, contract + '_Implementation');
    assert.equal(proxy.address, record(pkg, name, contract).address);
    const slot = await read(url, 'eth_getStorageAt', [
      proxy.address,
      implementationSlot,
      number,
    ]);
    assert.equal(
      slot.toLowerCase(),
      '0x' + word(impl.address),
      contract + ' implementation changed',
    );
    const code = await read(url, 'eth_getCode', [impl.address, number]);
    assert(
      code !== '0x' && code === impl.deployedBytecode,
      contract + ' implementation code differs',
    );
    // Later proxy artifacts have zero placeholders for the immutable admin constructor argument.
    const expected = bindAddress(
      proxy.deployedBytecode,
      offsets,
      proxy.args[1],
    );
    const deployed = await read(url, 'eth_getCode', [proxy.address, number]);
    assert(deployed === expected, contract + ' proxy code differs');
    summary.implementations[contract] = {
      proxy: proxy.address,
      implementation: impl.address,
    };
  }
  const registry = record('deploy', name, 'LandMetadataRegistry').address;
  const tunnelRecord = record('core', name, prefix + 'LandTunnelV2');
  const init = new Interface(tunnelRecord.abi).decodeFunctionData(
    'initialize',
    tunnelRecord.args[2],
  );
  const endpoints = prefix
    ? [
        [tunnel, '0x450d11f0', word(init._fxChild), 'fxChild'],
        [
          land,
          '0xce1b815f',
          word(init._trustedForwarder),
          'LAND trusted forwarder',
        ],
      ]
    : [
        [tunnel, '0xde9b771f', word(init._fxRoot), 'fxRoot'],
        [
          tunnel,
          '0xc0857ba0',
          word(init._checkpointManager),
          'checkpoint manager',
        ],
      ];
  const tokenRecord = record('core', name, prefix + 'Sand');
  assert.equal(tokenRecord.address, sand);
  const expectedToken = prefix
    ? bindAddress(
        tokenRecord.deployedBytecode,
        [1711, 2110, 2362, 5125, 6124],
        tokenRecord.args[3],
      )
    : tokenRecord.deployedBytecode;
  const deployedToken = await read(url, 'eth_getCode', [sand, number]);
  assert.equal(
    deployedToken === expectedToken,
    true,
    'legacy SAND runtime changed',
  );
  if (prefix) {
    summary.immutableOperator = tokenRecord.args[3];
    // Snapshot of mutable roles. Pause for review when these values change.
    const admin = '0xfD30a48Bc6c56E24B0ebF1B0117d750e2CFf7531';
    const forwarder = '0x53E74728531e72fDa9B0CC0975CD0B49278c6032';
    endpoints.push(
      [
        sand,
        '0x62f629e7',
        word(tokenRecord.args[0]),
        'Polygon SAND child manager',
      ],
      [sand, '0x8da5cb5b', word(admin), 'Polygon SAND owner'],
      [sand, '0x6e9960c3', word(admin), 'Polygon SAND admin'],
      [sand, '0xce1b815f', word(forwarder), 'Polygon SAND trusted forwarder'],
      [
        sand,
        '0x654b748a' + word(summary.immutableOperator),
        '0',
        'Polygon SAND operator mapping',
      ],
    );
  }
  for (const [to, data, expected, label] of [
    ...endpoints,
    [
      tunnel,
      '0xce1b815f',
      word(init._trustedForwarder),
      'tunnel trusted forwarder',
    ],
    [land, '0x9a7ac313', word(registry), 'getMetadataRegistry'],
    [tunnel, net.tokenSelector, word(land), 'tunnel LAND'],
    [tunnel, net.peerSelector, word(peer), 'tunnel peer'],
    [tunnel, '0x5c975abb', '0', 'paused'],
    [land, '0xaa271e1a' + word(tunnel), '1', 'tunnel isMinter'],
    [land, '0xaa271e1a' + word(sand), '0', 'SAND isMinter'],
    [land, '0x654b748a' + word(sand), '0', 'SAND isSuperOperator on LAND'],
    [sand, '0x654b748a' + word(land), '0', 'LAND isSuperOperator on SAND'],
  ]) {
    const value = await read(url, 'eth_call', [{to, data}, number]);
    assert.match(value, /^0x[0-9a-f]{64}$/i);
    assert.equal(value.toLowerCase(), '0x' + expected.padStart(64, '0'), label);
  }
  const check = await read(url, 'eth_getBlockByNumber', [number, false]);
  assert.equal(check.hash, hash, name + ' block changed during verification');
  return summary;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  for (const net of networks) {
    console.log(
      JSON.stringify(
        await verify(
          net,
          networks.find((other) => other !== net),
        ),
      ),
    );
  }
}
