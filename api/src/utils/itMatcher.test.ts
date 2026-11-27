import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  matchesITTag,
  buildTicketSummary,
  detectLocation,
  detectLocationInfo,
  parseLocationInput,
} from './itMatcher.js';

describe('matchesITTag', () => {
  it('doğru eşleşmeleri yakalar', () => {
    assert.equal(matchesITTag("IT: B Blok 204'te internet yok"), true);
    assert.equal(matchesITTag('it yazıcı çalışmıyor'), true);
    assert.equal(matchesITTag('Lütfen IT ekibi kontrol etsin'), true);
    assert.equal(matchesITTag('IT destek lazım AS'), true);
    assert.equal(matchesITTag('bt destek projeksiyon'), true);
    assert.equal(matchesITTag('IT SUPPORT needed in LAB'), true);
    assert.equal(matchesITTag('it support lütfen'), true);
    assert.equal(matchesITTag('BT: CR salonda hoparlör yok'), true);
    assert.equal(matchesITTag('bilgi işlem gelsin'), true);
  });

  it('Türkçe ı/İ ve bilgi işlem varyasyonlarını yakalar', () => {
    assert.equal(matchesITTag('ıt yazıcı çalışmıyor'), true);
    assert.equal(matchesITTag('İT projeksiyon bozuk'), true);
    assert.equal(matchesITTag('ıt destek lazım'), true);
    assert.equal(matchesITTag('İT DESTEK AS'), true);
    assert.equal(matchesITTag('BİLGİ İŞLEM gelsin'), true);
    assert.equal(matchesITTag('bilgı ıslem acil'), true);
    assert.equal(matchesITTag('Bilgi-Islem CR'), true);
    assert.equal(matchesITTag('bilgiislem yardım'), true);
    assert.equal(matchesITTag('bilgi işlemleri müdahale'), true);
  });

  it('yanlış eşleşmeleri reddeder', () => {
    assert.equal(matchesITTag('git pull yaptım'), false);
    assert.equal(matchesITTag('bit daha bekleyin'), false);
    assert.equal(matchesITTag('kritik hata'), false);
    assert.equal(matchesITTag(''), false);
  });
});

describe('detectLocation', () => {
  it('lokasyonları ayırır', () => {
    assert.equal(detectLocation('IT destek AS projeksiyon'), 'AS');
    assert.equal(detectLocation('CR salonda internet yok IT'), 'CR');
    assert.equal(detectLocation('KONFERANS salonu mikrofon IT'), 'KONFERANS');
    assert.equal(detectLocation('LAB bilgisayar açılmıyor bt'), 'LAB');
    assert.equal(detectLocation('laboratuvar yazıcı IT'), 'LAB');
    assert.equal(detectLocation('IT genel sorun'), 'DIGER');
  });

  it('AS120 / CR 120 tarzı kodları yakalar', () => {
    assert.deepEqual(detectLocationInfo('IT cr120 projeksiyon'), {
      location: 'CR',
      detail: 'CR 120',
    });
    assert.deepEqual(detectLocationInfo('bt destek CR 120'), {
      location: 'CR',
      detail: 'CR 120',
    });
    assert.deepEqual(detectLocationInfo('as120 internet yok IT'), {
      location: 'AS',
      detail: 'AS 120',
    });
    assert.deepEqual(detectLocationInfo('IT AS-204 yazıcı'), {
      location: 'AS',
      detail: 'AS 204',
    });
    assert.equal(parseLocationInput('cr120').location, 'CR');
    assert.equal(parseLocationInput('AS 120').detail, 'AS 120');
  });

  it('bilinen listeye yakın yazımları kanonikleştirir', () => {
    assert.deepEqual(detectLocationInfo('IT as.121 projeksiyon'), {
      location: 'AS',
      detail: 'AS 121',
    });
    assert.deepEqual(detectLocationInfo('bt CR-218 hoparlör'), {
      location: 'CR',
      detail: 'CR 218',
    });
    assert.deepEqual(detectLocationInfo('konferans salonu mikrofon IT'), {
      location: 'KONFERANS',
      detail: 'Konferans',
    });
    assert.deepEqual(parseLocationInput('as112'), {
      location: 'AS',
      detail: 'AS 112',
    });
  });
});

describe('buildTicketSummary', () => {
  it('kısa metni olduğu gibi bırakır', () => {
    assert.equal(buildTicketSummary('kısa'), 'kısa');
  });

  it('uzun metni kısaltır', () => {
    const long = 'a'.repeat(200);
    const summary = buildTicketSummary(long, 50);
    assert.ok(summary.length <= 50);
    assert.ok(summary.endsWith('…'));
  });
});
