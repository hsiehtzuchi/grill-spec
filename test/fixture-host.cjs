// For the sandboxed synthetic server only. The fixture has no other processes
// to discover and its only model provider is the local test peer.
const path=require('node:path');
const fs=require('node:fs');
const home=process.env.HOME;
if (!/^trial-[A-Za-z0-9]{6}$/.test(path.basename(home)) ||
    path.dirname(home)!==path.resolve(__dirname,'../.local') ||
    fs.realpathSync(home)!==home || process.cwd()!==path.join(home,'網頁工作室'))throw Error('Expected a temporary test home');
const proto=require('node:child_process').ChildProcess.prototype;
const original=proto.spawn;
proto.spawn=function(opts){
 const name=path.basename(opts.file);
 // The macOS test sandbox disallows setuid ps. Model its unavailable exit
 // without probing the real user's process table.
 if(name==='ps')opts={...opts,file:'/usr/bin/false'};
 if(name==='codex')opts={...opts,file:path.join(home,name)};
 return original.call(this,opts);
};
