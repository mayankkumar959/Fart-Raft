import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

test('manifest launches in standalone mode and each required icon has its declared PNG dimensions', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));
  assert.equal(manifest.display,'standalone'); assert.equal(manifest.start_url,'/'); assert.equal(manifest.scope,'/');
  for (const size of [192,512]) {
    const icon=manifest.icons.find(x=>x.sizes===`${size}x${size}`);assert(icon);
    const png=readFileSync('public'+icon.src);
    assert.equal(png.readUInt32BE(16),size); assert.equal(png.readUInt32BE(20),size);
  }
  const apple=readFileSync('public/icons/raft-180.png');
  assert.equal(apple.readUInt32BE(16),180);assert.equal(apple.readUInt32BE(20),180);
});

test('service worker intercepts navigation only and does not cache API or game assets', async () => {
  const handlers={};
  const cacheEntries=[];
  const offline={kind:'offline'};
  let online=true;
  const self={location:{origin:'https://game.test'},addEventListener:(n,fn)=>handlers[n]=fn,skipWaiting:()=>{},clients:{claim:()=>{}}};
  const caches={open:async()=>({addAll:async(list)=>cacheEntries.push(...list)}),keys:async()=>[],match:async()=>offline,delete:async()=>true};
  runInNewContext(readFileSync('public/sw.js','utf8'),{self,caches,URL,Response,fetch:async()=>{if(!online)throw new Error('offline');return {kind:'network'};}});
  let install;handlers.install({waitUntil:p=>install=p});await install;
  assert.deepEqual(Array.from(cacheEntries),['/offline.html','/icons/raft-192.png']);
  function request(path,mode,method='GET') {let result;handlers.fetch({request:{url:'https://game.test'+path,mode,method},respondWith:p=>result=p});return result;}
  assert.equal(request('/api/rooms','cors'),undefined);
  assert.equal(request('/api/rooms','navigate'),undefined);
  assert.equal(request('/_next/game.js','cors'),undefined);
  assert.equal(request('/api/rooms','cors','POST'),undefined);
  assert.equal((await request('/?room=ABCDEF','navigate')).kind,'network');
  online=false;
  assert.equal((await request('/?room=ABCDEF','navigate')).kind,'offline');
});
