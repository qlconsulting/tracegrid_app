import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNTRY_PMESII } from '../lib/tracegrid/country-pmesii';
import { countryCodeFor } from '../lib/tracegrid/intelligence/country-codes';
import { GENC_CODES, GENC_REVISION } from '../lib/tracegrid/intelligence/genc-codes';

test('a GENC code or a country name becomes the GENC 3-letter code', () => {
  for (const value of ['AFG', 'af', 'Afghanistan', ' afghanistan ']) assert.equal(countryCodeFor(value), 'AFG', value);
  assert.equal(countryCodeFor('Burma'), 'MMR');
  assert.equal(countryCodeFor('Myanmar'), 'MMR');
  assert.equal(countryCodeFor('XK'), 'XKS');
  assert.equal(countryCodeFor('Kosovo'), 'XKS');
  assert.equal(countryCodeFor('West Bank'), 'XWB');
  assert.equal(countryCodeFor('Palestine'), 'XWB');
  assert.equal(countryCodeFor('State of Palestine'), 'XWB');
  assert.equal(countryCodeFor('XG'), 'XGZ');
  assert.equal(countryCodeFor('Bahamas'), 'BHS');
  assert.equal(countryCodeFor('The Gambia'), 'GMB');
  assert.equal(countryCodeFor('Côte d’Ivoire'), 'CIV');
  assert.equal(countryCodeFor("Cote d'Ivoire"), 'CIV');
  assert.equal(countryCodeFor('Türkiye'), 'TUR');
  assert.equal(countryCodeFor('UK'), 'GBR');
  assert.equal(countryCodeFor('US'), 'USA');
});

test('codes GENC excludes and unknown names stay blank', () => {
  for (const value of ['PS', 'PSE', 'AX', 'ALA', 'UM', 'UMI', 'SJ', 'SJM', 'Atlantis', 'A', '']) {
    assert.equal(countryCodeFor(value), '', value);
  }
});

test('every country the PMESII catalog names has a GENC code', () => {
  for (const country of new Set(COUNTRY_PMESII.map(row => row.country))) assert.match(countryCodeFor(country), /^[A-Z]{3}$/, country);
});

test('the GENC table is the State Department list plus West Bank, Gaza Strip and Western Sahara', () => {
  assert.match(GENC_REVISION, /^CT:FMH-\d+; \d{1,2}-\d{1,2}-\d{4}$/);
  assert.ok(GENC_CODES.length >= 250);
  assert.equal(new Set(GENC_CODES.map(([alpha3]) => alpha3)).size, GENC_CODES.length);
  assert.equal(new Set(GENC_CODES.map(([, alpha2]) => alpha2)).size, GENC_CODES.length);
  for (const [alpha3, alpha2, name] of GENC_CODES) {
    assert.match(alpha3, /^[A-Z]{3}$/);
    assert.match(alpha2, /^[A-Z]{2}$/);
    assert.ok(name && !/\d$/.test(name), name);
  }
  for (const code of ['XWB', 'XGZ', 'ESH']) assert.ok(GENC_CODES.some(([alpha3]) => alpha3 === code), code);
});
