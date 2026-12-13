import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

export function once(source,before,after) {
  assert.equal(source.split(before).length,2,'Unexpected upstream revision: '+before);
  return source.replace(before,()=>after);
}

// Append the same local engine to both supported versions. The adapter for each
// pinned build is kept separate because React Compiler changes local bindings.
export function augment(source,{mount,bridge,rows}) {
  const read=name=>fs.readFileSync(path.join(import.meta.dirname,name),'utf8');
  const sources=['channel','rebuild','coverage','interview','preview','composer'].map(name=>
    read(name+'.mjs').replace(/^import \{[^}]+\} from '\.\/[a-z]+\.mjs';$/gm,'')
      .replace(/^export (?=(?:async )?function |const )/gm,''));
  const moduleText='const grillRows=ref=>'+rows+'(ref);const useGrillSpecLocal=(()=>{\n'+
    sources.join('\n')+'\nreturn useGrill;})();\n';
  return moduleText+once(source,mount,bridge+mount);
}
export function addStyle(html,name='assets/grill-spec.css') {
  return once(html,'</head>','<link rel="stylesheet" href="/' + name + '"></head>');
}
