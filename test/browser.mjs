import {webkit} from '../.local/bin/node_modules/playwright/index.mjs';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

export function browserFor(home,port="") {
  if(port && !/^[0-9]{1,5}$/.test(port)) throw Error("Invalid local port");
  const binary=process.env.GRILL_WEBKIT||[webkit.executablePath(),
    path.join(os.homedir(),'Library/Caches/ms-playwright/webkit-2388/pw_run.sh')].find(p=>fs.existsSync(p));
  if(!binary)throw Error('Missing Playwright WebKit');
  return webkit.launch({headless:true,executablePath:path.join(import.meta.dirname,'webkit-headless.sh'),
    env:{GRILL_PORT:port,GRILL_WEBKIT_BIN:binary,HOME:home,TMPDIR:home,PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'}});
}
