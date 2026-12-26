import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { zipYap, crc32 } from '../../js/zip.js';
import { yaz, girdiHazirla } from '../ortak.js';

test('zip: Python zipfile ile açılır, adlar ve içerik doğru', () => {
  girdiHazirla();
  const e = new TextEncoder();
  assert.equal(crc32(e.encode('123456789')), 0xcbf43926);
  const y = yaz('deneme.zip', Buffer.concat(zipYap([{ ad: 'ğüş_01.pdf', veri: e.encode('bir') }, { ad: 'b.pdf', veri: e.encode('ikinci dosya') }])));
  const s = execFileSync('python', ['-c', 'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({i.filename:z.read(i).decode() for i in z.infolist()}))', y], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(s), { 'ğüş_01.pdf': 'bir', 'b.pdf': 'ikinci dosya' });
});
