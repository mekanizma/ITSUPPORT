import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { phonesMatch, normalizeWaPhone } from './phone.js';
import {
  compactIdentityKey,
  namesMatch,
  normalizeWaUsername,
  usernameMatchesIdentity,
} from './waIdentity.js';

describe('phonesMatch international', () => {
  it('ülke kodu farkını yok sayar', () => {
    assert.equal(phonesMatch('905321112233', '5321112233'), true);
    assert.equal(phonesMatch('+90 532 111 22 33', '0532 111 22 33'), true);
    assert.equal(phonesMatch('96170123456', '70123456'), true);
    assert.equal(phonesMatch('+961 70 123 456', '70 123 456'), true);
  });

  it('farklı hatları reddeder', () => {
    assert.equal(phonesMatch('905321112233', '905321112244'), false);
  });

  it('LID / aşırı uzun id telefon sayılmaz', () => {
    assert.equal(normalizeWaPhone('12345678901234567890'), null);
  });
});

describe('username and name matching', () => {
  it('username normalize eder', () => {
    assert.equal(normalizeWaUsername('@Bilal.M'), 'bilal.m');
    assert.equal(normalizeWaUsername('Bilal Mahfouth'), null);
  });

  it('isimleri esnek eşler', () => {
    assert.equal(namesMatch('Bilal Mahfouth', 'bilal mahfouth'), true);
    assert.equal(namesMatch('Bilal Mahfouth', 'Bilal A. Mahfouth'), true);
    assert.equal(compactIdentityKey('Bilâl Mahfouth'), 'bilalmahfouth');
  });

  it('username ile ismi sıkıştırarak eşler', () => {
    assert.equal(
      usernameMatchesIdentity('bilalmahfouth', ['Bilal Mahfouth']),
      true,
    );
    assert.equal(
      usernameMatchesIdentity('bilal.mahfouth', ['Bilal Mahfouth']),
      true,
    );
    assert.equal(
      usernameMatchesIdentity('@bilal.m', ['bilal.m', 'someone else']),
      true,
    );
  });
});
