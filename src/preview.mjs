import {inspectSpec,draftContent} from './coverage.mjs';
import {decisionsFor,answerDecisions,decisionText,disposition} from './interview.mjs';
import {models,prepare,previewSession,sourceBlock,splitApplied} from './rebuild.mjs';
import {sendPreview,connectDevice} from './channel.mjs';

const planOptions=[
  ['GPT-6.2 Sol · Medium','6.2 Sol · 中'],['GPT-6.2 Sol · High','6.2 Sol · 高'],
  ['GPT-6.3 Astra · Medium','6.3 Astra · 中'],['GPT-6.3 Astra · High','6.3 Astra · 高']
].map(([name,short],i)=>({name,short,value:models[i]}));
const modes=[{name:'直接重建',value:'spec'},{name:'Grill Me · 分輪釐清',value:'grill'}];
const previewPref='grill-spec.preview.v3';
function preferences(){
  let saved;
  try{saved=JSON.parse(localStorage.getItem(previewPref))}catch{}
  return {model:planOptions.find(o=>o.value===saved?.model)?.value??models[0],
    mode:saved?.mode==='grill'?'grill':'spec',research:saved?.research===true};
}
export function createPreview({el,host,close,replace,valid,settings,rebuild,send=sendPreview}){
  const box=el('section','smart');
  box.hidden=true;
  box.setAttribute('aria-label','智慧重建');
  host.append(box);
  const connect=send.connect??connectDevice;
  // One fresh authenticated connection per click, including cache hits.
  const session=previewSession(send);
  const prefs=preferences();
  const applied=new Map();
  // While T3 reloads a conversation, an arriving result or error waits here.
  let revision=0,pending,launch,previewOptions,configuring=false,held=null;
  const release=()=>{held?.resolve();held=null};
  function display(){
    if(!settings)return;
    const option=planOptions.find(o=>o.value===prefs.model);
    const summary=option.short+(prefs.mode==='grill'?' · Grill Me':'')+' ▾';
    if(settings.textContent!==summary)settings.textContent=summary;
    settings.title='重建設定 · '+option.name+' · '+(prefs.mode==='grill'?'Grill Me':'直接重建');
    settings.title+=prefs.research?' · 規劃前研究開啟':'';
    settings.setAttribute('aria-label',settings.title);
    settings.setAttribute('aria-expanded',String(configuring));
    rebuild.title='透過 ChatGPT 方案 '+option.name+' 產生預覽，不送出對話';
  }
  display();
  // Enlarging T3's bottom composer also resizes its virtualized timeline.
  // Leave both in place when there is room to display the panel above it.
  function positionPanel(){
    const bounds=host.getBoundingClientRect();
    const scale=bounds.width/host.offsetWidth || 1;
    const room=Math.floor((bounds.top-12)/scale)-8;
    const above=room>=170 && getComputedStyle(host).position!=='static';
    box.classList.toggle('gs-above',above);
    box.style.setProperty('--gs-room',room+'px');
  }
  function reset(){
    window.removeEventListener('resize',positionPanel);
    revision++;
    pending?.abort();
    pending=launch=previewOptions=null;
    release();
    const changed=configuring,shown=!box.hidden;
    configuring=false;
    session.cancel();
    box.replaceChildren();
    box.hidden=true;
    // Only an open panel keeps its own choices. Others follow the saved ones.
    if(shown)Object.assign(prefs,preferences());
    if(changed||shown)display();
  }
  const button=(cls,text,fn)=>{
    const b=el('button',cls,text);
    b.onclick=fn;
    return b;
  };
  const label=(text,node)=>{
    const l=el('label','field',text);
    l.append(node);
    return l;
  };
  const note=text=>{
    const n=el('p','notice',text);
    n.setAttribute('role','status');
    return n;
  };
  const cancel=()=>button('dismiss','取消',()=>close());
  const show=(...nodes)=>{box.replaceChildren(...nodes);box.scrollTop=0};
  function selector(key,options){
    const select=el('select',key);
    for(const {name,value} of options){
      const opt=el('option','option',name);
      opt.value=value;
      select.append(opt);
    }
    select.value=prefs[key];
    select.onchange=()=>{
      prefs[key]=select.value;
      try{localStorage.setItem(previewPref,JSON.stringify(prefs))}catch{}
      display();
    };
    return select;
  }
  function start({draft,project,scope,thread},prior,optionsOnly=false){
    reset();
    const stamp=revision;
    const current=()=>stamp===revision&&valid();
    // Reopen a single recognizable applied block even after an edit or reload.
    const known=applied.get(draft)??splitApplied(draft);
    const originalDraft=known?.source??draft;
    const reopened=known?.proposal?decisionsFor([],draftContent([known.proposal]).questions).all:[];
    const choices={draft:originalDraft,project,previous:'',limits:''};
    let account,restore,contextText=prior?.text??'';
    const rounds=[];
    function limitsFor(history,compact=false){
      const base=!compact&&known?.proposal?[choices.limits,'上次可改草案（非授權，請依本次限制修訂）',known.proposal]
        .filter(Boolean).join('\n'):choices.limits;
      if(!history.length)return base;
      const last=history.at(-1);
      return [base,'Grill Me 第 '+history.length+' 輪',
        decisionText(last.decisions),...history.map(r=>r.extra?'使用者補充 '+r.extra:''),
        ...(!compact?['上輪草案與問題（非授權）',...last.lines]:[])].filter(Boolean).join('\n');
    }
    positionPanel();
    window.addEventListener('resize',positionPanel);
    box.hidden=false;
    function researchToggle(updated){
      const research=el('input','research');
      research.type='checkbox';
      research.checked=prefs.research;
      research.onchange=()=>{
        prefs.research=research.checked;
        try{localStorage.setItem(previewPref,JSON.stringify(prefs))}catch{}
        display();
        updated?.();
      };
      return research;
    }
    function configure(connected=false){
      previewOptions=null;
      configuring=true;
      display();
      const model=selector('model',planOptions),mode=selector('mode',modes);
      const include=el('input','include'),context=el('textarea','context'),limits=el('textarea','limits');
      include.type='checkbox';
      for(const t of [context,limits]){t.rows=2;t.spellcheck=false}
      context.value=contextText;
      include.checked=!!choices.previous;
      context.readOnly=!include.checked;
      context.setAttribute('aria-label','同一任務的前文');
      include.onchange=()=>{context.readOnly=!include.checked};
      limits.value=choices.limits;
      const research=researchToggle();
      const head=el('div','options');
      head.append(label('重建模型',model),label('重建方式',mode));
      const nodes=[head,label('規劃前研究',research),
        note('開啟後，送出時由目前代理先查專案和必要來源，再決定做法。重建只產生任務規格，使用 ChatGPT 方案。')];
      if(connected)nodes.unshift(el('span','connected','本機已連線'));
      if(draft.trim()){
        if(prior?.text)nodes.push(label('本次附上前一則訊息，可刪減',include),context);
        nodes.push(label('本次限制（選填）',limits));
        const details=el('details','details');
        details.append(el('summary','summary','查看重建指令與專案規則'));
        const explain=()=>{
          const plan=prepare({...choices,...prefs});
          if(plan)details.replaceChildren(details.firstChild,el('p','instruction',plan.instructions),el('p','rule',plan.rule));
        };
        details.ontoggle=explain;
        mode.addEventListener('change',explain);
        nodes.push(details);
      }
      const actions=el('div','actions');
      actions.append(button('dismiss',draft.trim()?'關閉並清除本次選項':'完成設定',()=>close()));
      if(!draft.trim()&&!connected)actions.prepend(button('check','檢查本機連線',()=>generatePreview(true)));
      if(draft.trim())actions.prepend(button('start','智慧重建',()=>launch?.()));
      show(...nodes,actions);
      launch=()=>{
        contextText=context.value;
        choices.previous=include.checked?contextText:'';
        choices.limits=limits.value;
        generatePreview();
      };
    }
    function connectionError(error){
      session.reset();
      const unpaired=error?.previewStatus==='unpaired'&&/^[a-f0-9]{32}$/i.test(error.fingerprint);
      const reason=unpaired?'此裝置尚未取得信任。核對下方公開裝置指紋後，請重新檢查。':
        error?.previewStatus==='account'?'ChatGPT 授權已變更或到期，請核對帳戶。':'本機服務無法連線。請確認服務已註冊。';
      const nodes=[note(reason+' 原稿保留。')];
      if(unpaired)nodes.push(el('code','fingerprint',error.fingerprint));
      show(...nodes,button('recheck','重新檢查',()=>generatePreview(true)),cancel());
    }
    async function generatePreview(checkOnly=false,nextRound,revisionDraft){
      if(pending||stamp!==revision||(!checkOnly&&(held||!current())))return;
      const alive=()=>stamp===revision&&(checkOnly||valid());
      const loaded=()=>!checkOnly&&held?.promise;
      configuring=false;
      display();
      const history=nextRound?[...rounds,nextRound]:rounds;
      const limits=[limitsFor(history),...(revisionDraft?['本次手改草案（非授權，請保留修訂）',...revisionDraft.lines]:[])].filter(Boolean).join('\n');
      const plan=prepare({...choices,...prefs,limits});
      if(!checkOnly&&!plan)return close();
      const control=pending=new AbortController();
      const signal=control.signal;
      const timer=setTimeout(()=>control.abort(),20000);
      let connected=false;
      show(note(checkOnly?'正在檢查本機連線…':'正在重建 · '+planOptions.find(o=>o.value===plan.model).name+' · 可隨時取消'),cancel());
      try{
        const aborted=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
        const device=await Promise.race([connect(signal),aborted]);
        clearTimeout(timer);
        signal.throwIfAborted();
        await loaded();
        if(!alive())return;
        if(!device?.code||!device.account)throw Error();
        if(checkOnly){
          if(account&&account!==device.account){
            choices.previous=choices.limits='';
            rounds.length=0;
            restore=null;
          }
          account=device.account;
          if(restore)restore(el('span','connected','本機已連線'));
          else configure(true);
          return;
        }
        if(account&&account!==device.account)throw Object.assign(Error(),{previewStatus:'account'});
        account=device.account;
        connected=true;
        const result=await session.run([scope,thread],plan,device);
        await loaded();
        if(current()){
          if(nextRound)rounds.push(nextRound);
          render(result,plan,revisionDraft);
        }
      }catch(error){
        await loaded();
        if(!alive())return;
        if(!connected||['account','unpaired'].includes(error?.previewStatus))return connectionError(error);
        const reason={
          busy:'模型服務暫時忙碌。',quota:'已達本工具可用的方案額度。',
          model:'此帳戶暫時無法使用所選模型，請在右下角換模型。',
          size:'文字超過本機傳輸容量，請分段重建。'
        }[error?.previewStatus]??'智慧重建目前無法使用，請檢查連線或回覆格式。';
        const message=note(reason+'原稿保留，沒有自動重試或切換模型。');
        if(restore)restore(message);
        else show(message,cancel());
      }finally{
        clearTimeout(timer);
        if(pending===control)pending=null;
      }
    }
    function render(result,plan,revisionDraft){
      const {lines,usage,ms,cached}=result;
      const interview=prefs.mode==='grill';
      const source={...choices,limits:limitsFor(rounds,true)};
      const original=()=>sourceBlock({...source,rule:plan.rule,research:prefs.research});
      const originalView=el('pre','original',original());
      const priorBoard=rounds.at(-1)?.decisions??reopened;
      const inspect=items=>inspectSpec({draft:choices.draft,previous:choices.previous,
        limits:choices.limits,lines:items,resolved:priorBoard});
      const initial=inspect(lines);
      const all=result.edited?lines:[...lines,...initial.additions];
      const board=decisionsFor(priorBoard,all,{reopening:!rounds.length&&!!reopened.length});
      const rows=el('div','items');
      rows.setAttribute('role','group');
      rows.setAttribute('aria-label','可編輯的草案');
      const valuesInRows=()=>[...rows.querySelectorAll('textarea')].map(t=>t.value);
      const parts=()=>valuesInRows().map(t=>t.trim()).filter(Boolean);
      const form=el('div','questions');
      const responses=new Map();
      const checks=el('details','checks');
      const structure=el('div','structure');
      const consent=el('input','consensus');
      consent.type='checkbox';
      const edits=()=>Object.fromEntries([...responses].map(([id,area])=>[id,area.value.trim()]));
      const dirty=()=>[...responses].some(([id,area])=>area.value.trim()!==(board.all.find(q=>q.id===id)?.answer??''));
      const openQuestions=()=>[...board.ready,...board.blocked].map(q=>q.raw);
      const apply=button('use','套用草稿',()=>{
        if(held)return;
        if(!current())return close();
        const text=parts();
        if(!text.length||dirty())return;
        if(interview)text.push(...openQuestions(),disposition(board,consent.checked));
        const value=[original(),...text].join('\n');
        if(replace(value)!==false){
          applied.delete(value);
          applied.set(value,{source:sourceBlock(source),proposal:text.join('\n')});
          if(applied.size>8)applied.delete(applied.keys().next().value);
        }
      });
      const refine=button('refine','依回答更新',()=>{
        if(!current()||pending||!dirty())return;
        const values=edits();
        const decisions=answerDecisions(board.all,values);
        const changedParent=board.answered.some(q=>q.answer!==values[q.id]);
        const keep=changedParent?[]:parts();
        const pendingItems=decisions.filter(q=>!q.answer).map(q=>q.raw);
        generatePreview(false,{lines:[...keep,...pendingItems],decisions,extra:values.extra??''});
      });
      function changed(){
        const unsaved=dirty();
        apply.disabled=!parts().length||unsaved;
        refine.disabled=!unsaved;
        const full=[...parts(),...(interview?openQuestions():[])];
        const check=inspect(full);
        const content=draftContent(full);
        structure.replaceChildren(...content.issues.filter(i=>i!=='尚有未決選擇'||!openQuestions().length).map(note));
        structure.hidden=!structure.childElementCount;
        add.textContent=content.missing.length?'補上 '+content.missing[0]:'新增一列';
        const missing=check.checks.filter(c=>!c.ok);
        checks.replaceChildren(el('summary','summary','本機檢查 · '+(missing.length?missing.length+' 項待核對':'已找到各項線索')));
        checks.append(note('依文字比對條件，可能漏判或誤判。待補欄位可編輯或移除。完整規格每個 T 都要有同號 A 和 E。'));
        for(const item of check.checks)checks.append(el('div','criterion',(item.ok?'✓ ':'○ ')+item.label));
        for(const warning of check.warnings)checks.append(note(warning));
        if(interview){
          consent.disabled=unsaved||!!openQuestions().length||!!content.issues.length;
          consent.checked=false;
          apply.textContent='套用待確認草稿';
        }
      }
      function appendRow(line){
        const row=el('div','item');
        if(initial.additions.includes(line))row.classList.add('gs-added');
        const area=el('textarea','edit');
        area.setAttribute('aria-label','項目 '+(rows.children.length+1));
        area.rows=2;area.value=line;area.oninput=changed;
        area.spellcheck=false;
        row.append(area,button('remove','移除',()=>{row.remove();changed()}));
        rows.append(row);
        return area;
      }
      if(result.edited){
        for(const line of result.edited)appendRow(line);
      }else{
        for(const line of all.filter(l=>l.startsWith('🔵')))appendRow(line);
        if(!interview){
          const questions=reopened.length?openQuestions():all.filter(l=>l.startsWith('🟠'));
          for(const line of questions)appendRow(line);
        }
      }
      const add=button('add','新增一列',()=>{
        const tag=draftContent(parts()).missing[0];
        const area=appendRow(tag?'🔵 '+tag+' ':'🔵 ');
        changed();
        area.focus();
      });
      const inputFor=(id,title,previous='')=>{
        const area=el('textarea',previous?'revise':'answer');
        area.rows=2;area.value=previous;area.spellcheck=false;
        area.oninput=changed;responses.set(id,area);
        return label(title,area);
      };
      if(interview){
        if(board.answered.length){
          const prior=el('details','answered');
          prior.append(el('summary','summary','已回答 '+board.answered.length+' 題 · 可修訂'));
          prior.append(note('修改前提會使下游答案失效，更新後重新釐清。'));
          for(const q of board.answered)prior.append(inputFor(q.id,q.id+' '+q.body,q.answer));
          form.append(prior);
        }
        for(const q of board.ready){
          const item=el('div','question');
          if(q.warning)item.append(note(q.warning));
          item.append(inputFor(q.id,q.id+' '+q.body));
          if(q.recommend){
            const adopt=button('adopt','採用建議',()=>{
              responses.get(q.id).value=q.recommend;changed();
            });
            item.append(el('p','reason','建議 '+q.recommend),adopt);
          }
          if(q.alternative)item.append(el('p','reason','替代 '+q.alternative));
          form.append(item);
        }
        for(const q of board.blocked)form.append(note(q.id+' 等待前提 '+q.parents.join('、')+'，先釐清前提再更新。'));
        if(!board.ready.length)form.append(inputFor('extra','補充選擇或修訂'));
        form.append(label('我已核對規格並確認共識，未另授權執行',consent));
        consent.onchange=()=>{apply.textContent=consent.checked?'套用已核對規格':'套用待確認草稿'};
      }
      changed();
      const metrics=cached?'沿用本次對話的預覽，未再請求。':
        '1 次請求 · '+(ms/1000).toFixed(1)+' 秒 · '+(usage?.tokens??'未回報')+' tokens';
      const evidence=el('details','evidence');
      evidence.append(el('summary','summary','原始需求、限制與用量'),
        originalView,
        note('輸入 '+(usage?.input??'未回報')+' · 輸出 '+(usage?.output??'未回報')+
          ' · 推理 '+(usage?.reasoning??'未回報')+' · 快取 '+(usage?.cached??'未回報')),
        el('code','hash',result.hash));
      const actions=el('div','actions');
      if(interview)actions.append(refine);
      actions.append(apply,cancel());
      const title=interview?'Grill Me · 第 '+(rounds.length+1)+' 輪 · '+board.ready.length+' 題可回答':'任務規格';
      const options=el('div','options');
      options.hidden=true;
      options.append(label('下次重建模型',selector('model',planOptions)),
        label('規劃前研究',researchToggle(()=>{
          originalView.textContent=original();
          changed();
        })),note('這裡可調整模型和研究選擇。取消預覽後可另選重建方式。'));
      const nodes=[el('strong','heading',title),options,checks,...(interview?[form]:[]),rows,structure,add,evidence,actions];
      if(revisionDraft)actions.prepend(button('recover','還原手改版本',()=>{
        configuring=false;
        display();
        render(revisionDraft,plan);
      }));
      const baseline=JSON.stringify(valuesInRows());
      previewOptions=()=>{
        if(!box.contains(options))return false;
        options.hidden=!options.hidden;
        configuring=!options.hidden;
        box.scrollTop=0;
        display();
        return true;
      };
      restore=message=>show(message,...nodes);
      launch=()=>{
        if(dirty())return refine.click();
        const text=parts();
        const saved=JSON.stringify(valuesInRows())===baseline&&!result.edited?undefined:
          {...result,lines:[...text,...(interview?openQuestions():[])],edited:valuesInRows()};
        options.hidden=true;
        generatePreview(false,undefined,saved);
      };
      restore(note(metrics));
    }
    launch=()=>generatePreview();
    if(optionsOnly)configure();
    else launch();
  }
  return {box,start,reset,dispose(){reset();session.reset();applied.clear()},
    // Move the panel, any request still running, to another composer or out of the page.
    bind(next){
      ({host,close,replace,valid,settings,rebuild}=next);
      window.removeEventListener('resize',positionPanel);
      if(!host)return box.remove();
      host.append(box);
      display();
      if(!box.hidden){positionPanel();window.addEventListener('resize',positionPanel)}
    },
    hold(on){if(!on)release();else held??=Promise.withResolvers()},
    toggleOptions(){return !!pending||!!previewOptions?.()},
    get configuring(){return configuring},run(){launch?.()}};
}
