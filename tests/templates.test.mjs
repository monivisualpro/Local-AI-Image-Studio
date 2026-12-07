import assert from 'node:assert/strict';
import { TEMPLATES, buildTemplate, getTemplate } from '../src/design/templates.ts';
import { getFormat, FORMATS } from '../src/design/formats.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const RTL = /[؀-ۿ]/, DEVA = /[ऀ-ॿ]/, LATIN = /[A-Za-z]/;
t('there are templates for YouTube, Poster, Print and Social, ids are unique and formats exist', () => {
  assert.ok(TEMPLATES.length >= 10); assert.equal(new Set(TEMPLATES.map(x => x.id)).size, TEMPLATES.length);
  for (const g of ['YouTube', 'Poster', 'Print', 'Social']) assert.ok(TEMPLATES.some(x => x.group === g), g);
  for (const x of TEMPLATES) assert.ok(FORMATS.some(f => f.id === x.formatId), x.id);
});
t('every template builds a document at its format size with boxes inside the page', () => {
  for (const x of TEMPLATES) {
    const { doc } = buildTemplate(x.id), f = getFormat(x.formatId);
    assert.equal(doc.width, f.final[0], x.id); assert.equal(doc.height, f.final[1], x.id); assert.ok(doc.layers.length >= 2, x.id);
    assert.equal(new Set(doc.layers.map(l => l.id)).size, doc.layers.length, 'layer ids unique ' + x.id);
    for (const l of doc.layers) { assert.ok(l.text.trim().length > 0, x.id); assert.ok(l.x >= 0 && l.y >= 0 && l.x + l.w <= 1.0001 && l.y < 1, `${x.id} ${l.role} box`); assert.ok(l.size > 0 && l.size < 40); }
  }
});
t('Arabic, Urdu and Hindi templates contain their own script in every layer and no Latin letters; English ones the reverse', () => {
  const rtl = TEMPLATES.filter(x => x.lang !== 'en'); assert.ok(rtl.some(x => x.lang === 'ar') && rtl.some(x => x.lang === 'ur') && rtl.some(x => x.lang === 'hi'));
  for (const x of TEMPLATES) for (const l of buildTemplate(x.id).doc.layers) {
    if (x.lang === 'en') assert.ok(!RTL.test(l.text) && !DEVA.test(l.text), `${x.id} should be Latin`);
    else if (x.lang === 'hi') { assert.ok(DEVA.test(l.text) && !RTL.test(l.text), `${x.id}: ${l.text}`); assert.ok(!LATIN.test(l.text), `${x.id} has Latin letters: ${l.text}`); }
    else { assert.ok(RTL.test(l.text), `${x.id}: ${l.text}`); assert.ok(!LATIN.test(l.text), `${x.id} has Latin letters: ${l.text}`); }
  }
});
t('highlighted words (*word*) are balanced and style ids were applied', () => {
  for (const x of TEMPLATES) for (const l of buildTemplate(x.id).doc.layers) assert.equal((l.text.match(/\*/g) || []).length % 2, 0, x.id + ' ' + l.text);
  const sale = buildTemplate('poster-sale').doc; assert.equal(sale.layers[1].fx.plate, 1, 'plate style on the subtitle'); assert.equal(sale.scrim.side, 'top');
});
t('unknown template id throws; getTemplate returns undefined', () => { assert.throws(() => buildTemplate('nope'), /Unknown template/); assert.equal(getTemplate('nope'), undefined); });
console.log(n + ' passed');
