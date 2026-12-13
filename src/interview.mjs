// All state is confined to the open preview. Only a user edit supplies an answer.
function parseDecision(raw){
  const text=raw.replace(/^🟠\s*/u,'').trim();
  const parts=text.split(/\s*[｜|]\s*/u);
  const [,id,parents,body]=parts[0].match(/^(?:(Q\d+)\s*(?:<-\s*(Q\d+(?:\s*[,、]\s*Q\d+)*))?[.:：、]?\s*)?(.+)$/iu)??[];
  const option=rx=>parts.slice(1).find(x=>rx.test(x))?.replace(rx,'').trim()??'';
  return {id:id?.toUpperCase(),parents:parents?.toUpperCase().match(/Q\d+/g)??[],
    body:body??text,raw,recommend:option(/^(?:建議(?:答案|選擇)?|Recommend(?:ed|ation)?)[：:\s]*/iu),alternative:option(/^(?:替代(?:方案)?|Alt(?:ernative)?)[：:\s]*/iu),answer:''};
}
const decisionKey=body=>body.replace(/[?？。]+$/u,'').replace(/\s+/gu,'').toLowerCase();
export function decisionsFor(prior,lines,{reopening=false}={}){
  const incoming=lines.filter(s=>s.startsWith('🟠')).map(parseDecision);
  const old=new Map(prior.map(row=>[row.id,row]));
  const reserved=new Set([...old.keys(),...incoming.flatMap(row=>[row.id,...row.parents])]);
  let seq=1;
  const fresh=()=>{while(reserved.has('Q'+seq))seq++;const id='Q'+seq++;reserved.add(id);return id};
  const aliases=new Map(),inherited=new Set(),next=[];
  // Resolve parent aliases before comparing dependent branches, even when the
  // model listed a child first. Broken links are handled after the merge.
  const ordered=new Set(),seen=new Set(),positions=new Map();
  const parentsById=new Map(incoming.filter(q=>q.id).map(q=>[q.id,q]));
  function visit(q){
    if(!q||seen.has(q))return;
    seen.add(q);
    for(const id of q.parents)visit(parentsById.get(id));
    ordered.add(q);
  }
  for(const q of incoming)visit(q);
  for(const q of ordered){
    const numbered=old.get(q.id);
    const parents=q.parents.map(p=>aliases.get(p)??p);
    const sameBranch=r=>(r.id===q.id&&!parents.length)||
      (parents.length===r.parents.length&&parents.every(p=>r.parents.includes(p)));
    const matches=r=>sameBranch(r)&&decisionKey(r.body)===decisionKey(q.body);
    // After a reopen the model has no stable question numbering. Inside a
    // live round only an unanswered question on the same branch can be reworded.
    const rewrite=numbered&&!numbered.answer&&!reopening&&sameBranch(numbered)&&
      !next.some(r=>r.id===q.id)&&!incoming.some(other=>other!==q&&decisionKey(other.body)===decisionKey(numbered.body));
    const same=rewrite?numbered:[...prior,...next].find(matches);
    if(same?.answer||next.some(r=>r.id===same?.id)){
      if(q.id&&q.id!==same.id&&!aliases.has(q.id))aliases.set(q.id,same.id);
      continue;
    }
    const id=same?.id??(q.id&&!old.has(q.id)&&!next.some(r=>r.id===q.id)?q.id:fresh());
    if(q.id&&q.id!==id&&!aliases.has(q.id))aliases.set(q.id,id);
    if(!q.parents.length)inherited.add(id);
    positions.set(id,incoming.indexOf(q));
    next.push({...q,id,parents:q.parents.length?q.parents:same?.parents??[]});
  }
  next.sort((a,b)=>positions.get(a.id)-positions.get(b.id));
  for(const row of next){
    if(!inherited.has(row.id))row.parents=row.parents.map(k=>aliases.get(k)??k);
    const links=row.parents.length?' <- '+row.parents.join(','):'';
    const text=row.raw.replace(/^🟠\s*(?:Q\d+\s*(?:<-\s*Q\d+(?:\s*[,、]\s*Q\d+)*)?[.:：、]?\s*)?/iu,'');
    row.raw='🟠 '+row.id+links+' '+text;
  }
  const known=new Set(next.map(q=>q.id));
  // A partial reply never settles the remaining choices. Only explicit
  // upstream revisions invalidate already presented branches.
  const keep=prior.filter(q=>q.answer||!known.has(q.id));
  // Drop just the broken links. Valid prerequisites still gate the question,
  // and the user must supply a real answer before anything is settled.
  const merged=[...keep,...next];
  const byId=new Map(merged.map(q=>[q.id,q]));
  function cyclic(from,target,seen=new Set()){
    if(from===target)return true;
    if(seen.has(from))return false;
    seen.add(from);
    return byId.get(from)?.parents.some(p=>cyclic(p,target,seen))??false;
  }
  const all=merged.map(q=>{
    const bad=q.parents.filter(p=>!byId.has(p)||cyclic(p,q.id));
    if(!bad.length)return q;
    const parents=q.parents.filter(p=>!bad.includes(p));
    const links=parents.length?' <- '+parents.join(','):'';
    const raw=q.raw.replace(/^🟠 Q\d+ <- Q\d+(?:,Q\d+)*/u,'🟠 '+q.id+links);
    return {...q,parents,raw,warning:'前提 '+bad.join('、')+' 缺漏或循環，請直接釐清這一題。'};
  });
  const ready=[],blocked=[],answered=[];
  for(const q of all){
    if(q.answer)answered.push(q);
    else if(q.parents.every(id=>all.some(p=>p.id===id&&p.answer)))ready.push(q);
    else blocked.push(q);
  }
  return {all,ready,blocked,answered};
}

export function answerDecisions(rows,values){
  const changed=new Set(),removed=new Set();
  const result=rows.map(row=>{
    if(!Object.hasOwn(values,row.id)||!row.parents.every(k=>rows.some(p=>p.id===k&&p.answer)))return row;
    const answer=values[row.id].trim();
    if(row.answer&&row.answer!==answer)changed.add(row.id);
    return {...row,answer};
  });
  // Invalidate transitive dependents even if the user edited both in one pass.
  let count;
  do{
    count=removed.size;
    for(const q of rows)if(q.parents.some(p=>changed.has(p)||removed.has(p)))removed.add(q.id);
  }while(removed.size!==count);
  return result.filter(q=>!removed.has(q.id));
}

export function decisionText(rows){
  return rows.filter(q=>q.answer).map(q=>q.id+' '+q.body+'\n使用者回答 '+q.answer).join('\n');
}
export function disposition(board,confirmed){
  if(board.ready.length||board.blocked.length)return 'Grill Me 尚有待確認的決策，先釐清再執行。';
  return confirmed?'Grill Me 共識已確認，僅指規格，沒有額外執行授權。':'Grill Me 共識尚未確認，先核對規格再執行。';
}
