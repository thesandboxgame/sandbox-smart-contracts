const {expect} = require('chai');
const {assertStorageUpgradeSafe} = require('@openzeppelin/upgrades-core');
const v1 = require('../storage/Sand.v1.json');

describe('Upgrade validation guardrails', function () {
  it('rejects removed token fields and changed inherited nonce storage', function () {
    const missingCounter = structuredClone(v1);
    missingCounter.storage.pop();
    expect(() => assertStorageUpgradeSafe(v1, missingCounter)).to.throw(
      /incompatible/,
    );
    const brokenPermit = structuredClone(v1);
    brokenPermit.namespaces['erc7201:openzeppelin.storage.Nonces'][0].type =
      't_uint256';
    expect(() => assertStorageUpgradeSafe(v1, brokenPermit)).to.throw(
      /incompatible/,
    );
  });
});
