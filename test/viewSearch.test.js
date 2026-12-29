import assert from 'node:assert/strict';
import test from 'node:test';
import { places } from '../src/places.js';
import { matchingViews } from '../src/viewSearch.js';
import views from '../public/materials/views.js';

test('視點依原編號跳轉，古希臘文可省略附加符號，英文可調整詞序', () => {
  for (const query of ['#156', '0156', 'DOLPHIN GOLDEN', 'χρυσους δελφισ', 'χρυσοῦς δελφίς']) {
    assert.deepEqual(matchingViews(places, query), [155]);
  }
  assert.deepEqual(matchingViews(places, '0'), []);
  assert.deepEqual(matchingViews(places, '23985'), []);
  assert.deepEqual(matchingViews(places, 'market coastal'), [173]);
  assert.deepEqual(matchingViews(places, 'κλυδων'), [174]);
  assert.deepEqual(matchingViews(places, '#176'), [175]);
  assert.deepEqual(matchingViews(places, 'city plain'), [176]);
  assert.deepEqual(matchingViews(places, 'αυλαι'), [177]);
  assert.deepEqual(matchingViews(places, 'blossom'), [178]);
  assert.deepEqual(matchingViews(places, 'ΑΦΡΟΣ'), [179]);
  assert.deepEqual(matchingViews(places, 'olive branches'), [180]);
  assert.deepEqual(matchingViews(places, 'φυλλα ελαιας'), [181]);
  assert.deepEqual(matchingViews(places, 'wave impact'), [182]);
  assert.deepEqual(matchingViews(places, 'inside canopy'), [183]);
  assert.deepEqual(matchingViews(places, 'ρανιδες θαλαττης'), [184]);
  assert.deepEqual(matchingViews(places, 'sea droplets'), [184]);
  assert.deepEqual(matchingViews(places, 'διαλογος'), [185]);
  assert.deepEqual(matchingViews(places, 'cart turn'), [186]);
  assert.deepEqual(matchingViews(places, 'harbor lanes'), [187]);
  assert.deepEqual(matchingViews(places, '  '), places.map((_, i) => i));
});

test('比較頁連到對應的現場視點，每組可以獨立分享', () => {
  assert.equal(views.length, new Set(views.map((entry) => entry.key)).size);
  for (const { name, english, id, hour, population } of views) {
    assert.equal(name, places[id - 1].name);
    assert.equal(english, places[id - 1].english);
    assert.ok(hour >= 0 && hour < 24 && population >= 0 && population <= 100);
  }
});
