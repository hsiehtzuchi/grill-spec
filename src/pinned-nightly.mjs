// Inputs from the official Apple Silicon release. This module never installs or opens an app.
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as asar from '../.local/bin/node_modules/@electron/asar/lib/asar.js';
export const root=path.resolve(import.meta.dirname,'..');
export const release='0.1.16-nightly.20261212.6093';
export const commit='59f7df5494f4';
export const sha='1f19b23727a15f8c321f62284507773c400248c4d8c2d862295872913de3c8de';
export const folder=path.join(root,'.local/releases');
export const zip=path.join(folder,'t3-nightly.zip');
export const client='apps/server/dist/client/';
export async function verify(){
  assert.equal(fs.realpathSync(folder),folder);
  assert.equal(fs.realpathSync(zip),zip);
  const hash=createHash('sha256');
  for await(const bytes of fs.createReadStream(zip))hash.update(bytes);
  assert.equal(hash.digest('hex'),sha,'安裝包與選定發行檔不符。');
}
export const app=path.join(folder,'signed','T3 Code (Nightly).app');
export const input=path.join(app,'Contents/Resources/app.asar');
export async function verifyBundle(){
  await verify();
  assert.equal(fs.realpathSync(input),input);
  execFileSync('/usr/bin/codesign',['--verify','--deep','--strict','-R=anchor apple generic and identifier "com.t3tools.t3code" and certificate leaf[subject.OU] = "ARK85ZXQ4Z"',app]);
  const pkg=JSON.parse(asar.extractFile(input,'package.json'));
  assert.equal(pkg.version,release);
  assert.equal(pkg.t3codeCommitHash,commit);
  const main=asar.extractFile(input,'apps/desktop/dist-electron/main.cjs').toString();
  assert.ok(main.includes('customFrontend') && main.includes('assetDirectory'),'桌面程式沒有預期的自訂介面功能。');
}
export async function extract(){
  await verifyBundle();
  const namesInApp=asar.listPackage(input).filter(name=>name.startsWith('/'+client)).map(name=>name.slice(client.length+1))
    .filter(name=>name&&asar.statFile(input,client+name).size!==undefined);
  assert.ok(namesInApp.includes('index.html'));
  const files=new Map();
  for (const name of namesInApp){
    assert.ok(!name.includes('\\')&&!name.split('/').some(part=>!part||part==='..'||part==='.'));
    const entry=asar.statFile(input,client+name);
    assert.ok(!entry.link);
    if(entry.unpacked){
      const file=path.join(input+'.unpacked',client,name);
      assert.equal(fs.realpathSync(file),file);
    }
    const data=asar.extractFile(input,client+name);
    assert.equal(data.length,entry.size);
    files.set(name,data);
  }
  return files;
}
