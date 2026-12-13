// Test the exact output directory in an isolated WebKit session. Only this
// disposable server is unpacked; T3 provides its own backend when installed.
import {input,root,client} from '../src/pinned-nightly.mjs';
import {nightly} from '../src/nightly-adapter.mjs';
import {buildFrontend,publishFrontend} from '../src/frontend.mjs';
import * as archive from '../.local/bin/node_modules/@electron/asar/lib/asar.js';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const frontend=await buildFrontend(nightly);
for(const binding of ['Ht=ct!==null','pendingUserInputs:Rt','gitCwd:ve','canOperateThread:c'])
  assert.ok(frontend.files.get(frontend.route).includes(binding),binding);
export const folder=publishFrontend(frontend);
export const route=frontend.route;
export const backend=fs.mkdtempSync(path.join(root,'.local/fixture-server-'));
export const bin=path.join(backend,'apps/server/dist/bin.mjs');
export const cleanupBackend=()=>fs.rmSync(backend,{recursive:true,force:true});
process.once('exit',cleanupBackend);
archive.extractAll(input,backend);
assert.ok(fs.statSync(bin).isFile());
const dest=path.join(backend,client);
export const bundled=path.join(backend,'bundled');
fs.renameSync(dest,bundled);
fs.cpSync(folder,dest,{recursive:true});
console.log('Testing',folder);
