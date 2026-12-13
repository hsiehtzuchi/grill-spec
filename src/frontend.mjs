import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {deviceStore} from '../tools/device.mjs';
import {addStyle,augment} from './renderer.mjs';
import {root,release,extract} from './pinned-nightly.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex');
export function frontendHash(files){
  const h=createHash('sha256');
  for(const name of [...files.keys()].sort())h.update(name+'\0'+digest(files.get(name))+'\n');
  return h.digest('hex');
}
// Electron uses the same t3code://app origin for both frontends. Give the
// changed module and every importer (including Vite preload tables and cycles)
// new URLs. Leave unrelated assets byte-identical, and never purge app caches.
function versionImports(files, route) {
  const assetNames=new Set([...files.keys()].filter(name=>/^assets\/[\w.-]+\.js$/.test(name))
    .map(name=>path.posix.basename(name)));
  const token=/[\w.-]+\.js\b/g;
  const importers=new Map();
  const text=new Map();
  for(const [file,bytes] of files){
    if(!/\.(?:m?js|html|json|css)$/.test(file))continue;
    const source=bytes.toString();
    text.set(file,source);
    for(const match of source.matchAll(token)){
      const name=match[0];
      if(!assetNames.has(name))continue;
      if(!importers.has(name))importers.set(name,new Set());
      importers.get(name).add(file);
    }
  }
  const changed=new Set([route]);
  const prefix='gs-'+frontendHash(files).slice(0,12)+'-';
  const names=new Map();
  // JS Set iteration visits newly discovered parents once.
  for(const file of changed){
    const base=path.posix.basename(file);
    assert.ok(assetNames.has(base) && file==='assets/'+base,file);
    names.set(base,prefix+base);
    for(const parent of importers.get(base)??[]){
      if(parent.endsWith('.js'))changed.add(parent);
      else assert.ok(parent.endsWith('.html') || parent==='.vite/manifest.json',parent);
    }
  }
  const output=new Map();
  const rename=file=>changed.has(file)?'assets/'+names.get(path.posix.basename(file)):file;
  for(const [file,bytes] of files){
    const target=rename(file);
    assert.ok(!output.has(target));
    const source=text.get(file);
    const next=source?.replace(token,name=>names.get(name)??name);
    output.set(target,next===source?bytes:Buffer.from(next));
  }
  assert.ok(output.get('index.html').includes('/assets/'+prefix));
  return {files:output,route:rename(route),hash:frontendHash(output)};
}

export async function buildFrontend(adapter) {
  const files=await extract();
  const publicAsset='assets/grill-spec-host.json';
  assert.ok(!files.has(publicAsset));
  files.set(publicAsset,Buffer.from(JSON.stringify({point:deviceStore().init()})));
  const source=files.get(adapter.route);
  assert.ok(source);
  assert.equal(digest(source),adapter.sha256,'介面版本不符，未修改任何檔案。');
  files.set(adapter.route,Buffer.from(augment(source.toString(),adapter)));
  const style=fs.readFileSync(path.join(root,'src/composer.css'));
  const name='assets/grill-spec-'+digest(style).slice(0,12)+'.css';
  assert.ok(!files.has(name));
  files.set('index.html',Buffer.from(addStyle(files.get('index.html').toString(),name)));
  files.set(name,style);
  return versionImports(files,adapter.route);
}

// Never rewrite a folder already trusted or watched by the T3 app.
export function publishFrontend({files,hash}){
  assert.equal(frontendHash(files),hash);
  const library=path.join(root,'desktop');
  fs.mkdirSync(library,{mode:0o700,recursive:true});
  assert.equal(fs.realpathSync(library),library);
  const target=path.join(library,release+'-'+hash.slice(0,12));
  if (!fs.existsSync(target)){
    const tmp=fs.mkdtempSync(path.join(library,'.staging-'));
    try {
      for(const [name,bytes] of files){
        const dest=path.resolve(tmp,name);
        assert.ok(dest.startsWith(tmp+path.sep));
        fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});
        fs.writeFileSync(dest,bytes,{flag:'wx',mode:0o400});
      }
      fs.renameSync(tmp,target);
    }finally{fs.rmSync(tmp,{recursive:true,force:true})}
  }
  assert.equal(fs.realpathSync(target),target);
  const entries=fs.readdirSync(target,{recursive:true,withFileTypes:true});
  assert.ok(entries.every(e=>e.isFile()||e.isDirectory()));
  assert.equal(entries.filter(e=>e.isFile()).length,files.size);
  for (const [name,data] of files){
    const file=path.join(target,name);
    assert.equal(fs.realpathSync(file),file);
    assert.ok(fs.readFileSync(file).equals(data),name);
  }
  return target;
}
export function checkJavaScript(files,route){
  execFileSync(process.execPath,['--input-type=module','--check'],{input:files.get(route),stdio:['pipe','ignore','pipe']});
}
