// Read an explicitly submitted Grill Spec from stdin. This module is deliberately
// offline: it cannot read a workspace, authorize work or create any files.
import {readFileSync} from 'node:fs';
import {markerAt} from '../src/rebuild.mjs';
import {inspectSpec,draftContent} from '../src/coverage.mjs';

export function intake(text){
  const parts=text.replaceAll('\r\n','\n').trim().split('\n');
  if(parts[0]!=='Grill Spec'||parts[1]!=='原始需求')throw Error('需要已送出的 Grill Spec 原文。');
  const index=markerAt(parts);
  if(index<0)throw Error('找不到唯一的規格分隔行，請核對原文。');
  const flag=parts[index-1];
  if(!/^規劃前研究：(開啟|關閉)$/.test(flag))throw Error('研究選擇不明，請以本次明確設定為準。');
  const source=parts.slice(2,index-1).join('\n');
  const lines=parts.slice(index+1).filter(s=>s.trim());
  if(!source.trim()||!lines.length)throw Error('缺原始需求或草案。');
  const {requirements,questions,notes,issues}=draftContent(lines);
  const research=flag.endsWith('開啟');
  const {checks,warnings}=inspectSpec({draft:source.split('\n限制與訪談紀錄（僅使用者回答代表選擇）\n')[0],lines});
  return {source,research,requirements,questions,notes,checks,warnings,issues};
}

if(import.meta.main){
  try{
    const report=intake(readFileSync(0,'utf8'));
    console.log(JSON.stringify(report,null,2));
    if(report.issues.length)process.exitCode=1;
  }catch(error){console.error(error.message);process.exitCode=2}
}
