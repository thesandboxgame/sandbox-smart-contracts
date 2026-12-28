const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {artifacts, ethers} = require('hardhat');
const {checkUpgrades} = require('./check-upgrades');

// Check compiled NatSpec (including @inheritdoc) rather than counting source comments.
async function checkBuild() {
  const report = {};
  for (const name of await artifacts.getAllFullyQualifiedNames()) {
    if (!name.startsWith('contracts/') || name.includes('/mocks/')) continue;
    const [file, contract] = name.split(':');
    const {output} = await artifacts.getBuildInfo(name);
    const {abi, devdoc, userdoc, storageLayout, evm} =
      output.contracts[file][contract];
    const runtimeBytes = evm.deployedBytecode.object.length / 2;
    assert(runtimeBytes <= 24576, name + ' exceeds the EVM code size limit');
    const definition = output.sources[file].ast.nodes.find(
      (node) => node.name === contract,
    );
    const iface = new ethers.Interface(abi);
    for (const fn of definition.nodes) {
      if (fn.nodeType === 'VariableDeclaration' && fn.visibility === 'public') {
        const getter = iface.getFunction(fn.name).format();
        assert(
          userdoc.methods[getter]?.notice,
          contract + '.' + getter + ' needs @notice',
        );
      }
      if (fn.nodeType === 'EventDefinition') {
        const key = iface.getEvent('0x' + fn.eventSelector).format();
        assert(
          userdoc.events[key]?.notice,
          contract + '.' + key + ' needs @notice',
        );
        for (const input of fn.parameters.parameters) {
          assert(
            devdoc.events[key]?.params?.[input.name],
            key + ' needs @param ' + input.name,
          );
        }
      }
      if (fn.nodeType !== 'FunctionDefinition') continue;
      const constructor = fn.kind === 'constructor';
      if (!constructor && !fn.functionSelector) continue;
      const key = constructor
        ? 'constructor'
        : iface.getFunction('0x' + fn.functionSelector).format();
      const label = contract + '.' + key;
      assert(userdoc.methods[key]?.notice, label + ' needs @notice');
      for (const input of fn.parameters.parameters) {
        assert(
          devdoc.methods[key]?.params?.[input.name],
          label + ' needs @param ' + input.name,
        );
      }
      const returns = fn.returnParameters.parameters.length;
      assert.equal(
        Object.keys(devdoc.methods[key]?.returns ?? {}).length,
        returns,
        label + ' needs @return',
      );
    }
    report[name] = {runtimeBytes, storageLayout, userdoc, devdoc};
  }
  assert(report['contracts/Sand.sol:Sand'], 'Compile SAND first');
  report.upgrades = await checkUpgrades();
  await fs.writeFile(
    'cache/sand-review.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(
    'Checked size, NatSpec, governance artifacts and upgrade layouts. Wrote cache/sand-review.json',
  );
}

checkBuild().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
