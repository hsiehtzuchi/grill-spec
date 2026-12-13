import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFrontend} from '../src/frontend.mjs';
import {nightly} from '../src/nightly-adapter.mjs';
import {extract} from '../src/pinned-nightly.mjs';
import {init,parse} from '../.local/bin/node_modules/es-module-lexer/dist/lexer.js';
import path from 'node:path';

test('同一 T3 網址下，啟用自訂介面不會重新使用原廠對話程式及其載入程式的網址',async()=>{
  const original=await extract();
  const {files,route=nightly.route}=await buildFrontend(nightly);
  const oldEntry=original.get('index.html').toString().match(/type="module"[^>]* src="\/([^"]+)"/)[1];
  const entry=files.get('index.html').toString().match(/type="module"[^>]* src="\/([^"]+)"/)[1];
  const style=files.get('index.html').toString().match(/href="\/(assets\/grill-spec-[0-9a-f]{12}\.css)"/)?.[1];
  assert.ok(style && files.get(style).includes('.gs-rebuild'));
  assert.notEqual(route,nightly.route);
  assert.notEqual(entry,oldEntry);
  assert.ok(files.has(entry));
  assert.ok(files.get(route).includes('useGrillSpecLocal(Z,Qa,'));
  assert.ok(!files.has(nightly.route));
  assert.ok(!files.has(oldEntry));
  const manifest=JSON.parse(files.get('.vite/manifest.json'));
  assert.equal(manifest['_ChatView-TCRxJdjp.js'].file,route);
  for(const info of Object.values(manifest)){
    assert.ok(files.has(info.file),info.file);
    for(const key of [...info.imports??[],...info.dynamicImports??[]])assert.ok(manifest[key],key);
  }
  await init;
  for(const [file,bytes] of files){
    if(file.endsWith('.js') && original.has(file))assert.ok(bytes.equals(original.get(file)),file);
    if(/\.(?:js|html|json)$/.test(file))assert.ok(!bytes.includes('/ChatView-TCRxJdjp.js'),file);
    if(!file.endsWith('.js') || !file.startsWith('assets/'))continue;
    for(const {n:name} of parse(bytes.toString())[0]){
      if(!name?.startsWith('./'))continue;
      const dest=path.posix.join(path.posix.dirname(file),name);
      assert.ok(files.has(dest),file+' → '+dest);
    }
  }
});
