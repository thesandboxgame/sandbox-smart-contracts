require('@nomicfoundation/hardhat-ethers');
require('@nomicfoundation/hardhat-chai-matchers');
require('solidity-coverage');
require('hardhat-gas-reporter');

module.exports = {
  defaultNetwork: 'hardhat',
  gasReporter: {enabled: process.env.REPORT_GAS === 'true', noColors: true},
  solidity: {
    version: '0.8.26',
    settings: {
      evmVersion: 'cancun',
      optimizer: {enabled: true, runs: 200},
      outputSelection: {'*': {'*': ['storageLayout', 'devdoc', 'userdoc']}},
    },
  },
};
