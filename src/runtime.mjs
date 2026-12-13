import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

// Whitelist the launch environment. Do not inherit T3 session bindings,
// provider-specific homes, pairing material or debug flags.
export function serverOptions(profile,home){
  const root=path.resolve(import.meta.dirname,'..');
  assert.equal(fs.realpathSync(path.dirname(profile)),path.dirname(profile));
  fs.mkdirSync(profile,{recursive:true,mode:0o700});
  for(const directory of [profile,path.join(profile,'userdata'),path.join(profile,'caches')]){
    if(fs.lstatSync(directory,{throwIfNoEntry:false}))assert.equal(fs.realpathSync(directory),directory);
  }
  const env={HOME:home,LANG:'zh_TW.UTF-8',SHELL:'/bin/zsh',
    PATH:'/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin:'+home+'/.local/bin',
    T3CODE_HOME:profile,T3CODE_TELEMETRY_ENABLED:'false',T3CODE_NO_BROWSER:'true',
    TMPDIR:path.join(root,'.local','tmp'),BROWSER:'/usr/bin/false'};
  const args=['start','--no-browser','--host','127.0.0.1','--base-dir',profile,'--auto-bootstrap-project-from-cwd'];
  return {args,env};
}
