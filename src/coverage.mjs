// Local hints only. The caller supplies selected context, never the whole thread.
// Keep checks about the model's text separate from the user's immutable source.
export function incompleteField(body){
  return !body.trim() || /^[.、:：。\s]+$/u.test(body) || /待補｜|To fill —|[（(](?:待填|待補|TBD)[）)]|^(?:待填|待補|TBD|To fill)(?:$|[\s。:：｜])/iu.test(body.trim());
}

// An edited field may span several lines. Only a fresh marker or an interview
// status starts a new record, both in the preview and after submission.
function draftLines(items){
  const result=[];
  for(const line of items.join('\n').split(/\r?\n/u)){
    if(!line.trim())continue;
    if(!result.length||/^(?:🔵|🟠|Grill Me )/u.test(line.trimStart()))result.push(line.trimStart());
    else result[result.length-1]+='\n'+line;
  }
  return result;
}

// Structural requirements for a complete numbered specification. Suggestions
// about domain language remain advisory and cannot grant or veto consent.
export function draftContent(lines){
  const requirements=new Map(),questions=[],notes=[],issues=[];
  const rows=new Map();
  for(const line of draftLines(lines)){
    if(line.startsWith('🟠')){questions.push(line);continue}
    const match=line.match(/^🔵\s*([TAE])(\d{1,6})\b[.、：:]?\s*(.*)$/isu);
    if(!match){notes.push(line);continue}
    const [,tag,num,body]=match;
    const kind=tag.toUpperCase();
    if(incompleteField(body))issues.push(kind+num+' 尚有待補欄位');
    const key=kind+num;
    if(rows.has(key))issues.push('重複編號 '+key);
    rows.set(key,body);
    if(kind==='T')requirements.set(num,body);
  }
  const mapped=[],missing=[];
  for(const [num,need] of requirements){
    const acceptance=rows.get('A'+num)??'',exception=rows.get('E'+num)??'';
    for(const kind of ['A','E'])if(!rows.has(kind+num))missing.push(kind+num);
    if(!acceptance)issues.push('T'+num+' 缺正常驗收');
    if(!exception)issues.push('T'+num+' 缺例外結果');
    mapped.push({id:'R'+num,priority:mapped.length+1,need,source:'T'+num,acceptance,exception});
  }
  for(const key of rows.keys())if(!requirements.has(key.slice(1)))issues.push('未連到任務 '+key);
  if(!mapped.length)issues.push('未找到編號任務，請先核對原文');
  if(questions.length||notes.some(line=>/共識尚未確認|尚有待確認/.test(line)))issues.push('尚有未決選擇');
  if(notes.some(line=>incompleteField(line.replace(/^🔵\s*/u,''))))issues.push('尚有待補欄位');
  return {requirements:mapped,questions,notes,issues,missing};
}

export function inspectSpec({draft,previous='',limits='',lines=[],resolved=[]}) {
  const checks=[], additions=[], warnings=[];
  const current=draft+'\n'+limits;
  const requested=(/換題|另起一題|new topic/i.test(draft)?'':previous)+'\n'+current;
  const source=[requested,...resolved.map(q=>q.answer)].filter(Boolean).join('\n');
  const language=requested.match(/繁體中文|繁中|用中文|中文回答|in Chinese|英文(?:版|回答|輸出|撰寫|回覆)|(?:只|請|使)?(?:用|以|成)英文|全英文|英語回答|English only|in English|only English|(?:用|以)(?:日|法|德|西班牙|韓)文|(?:日|法|德|西班牙|韓)文輸出|in (?:Japanese|French|Spanish|German|Korean)/gi)?.at(-1);
  const english=/英|English/i.test(language);
  const unsupported=language && !english && !/中|Chinese/i.test(language);
  const local=(zh,en)=>english?en:zh;
  const rows=draftLines(lines).map(line=>{
    const [,marker,kind,number,body]=line.match(/^(🔵|🟠)\s*(?:([TAEQ])(\d{1,6})\b[.、:：]?\s*)?(.*)$/isu) || [];
    return {marker,kind:kind?.toUpperCase(),number:Number(number),body:body||''};
  });
  const blue=rows.filter(r=>r.marker==='🔵' && r.body && !incompleteField(r.body));
  if(rows.some(r=>r.marker==='🔵'&&(r.kind||r.body)&&incompleteField(r.body)))
    checks.push({id:'incomplete',label:'草案仍有待填內容',ok:false});
  const text=blue.map(r=>r.body).join('\n');
  const has=re=>re.test(text);
  const applies=re=>re.test(source);
  const only=/(?:只|僅)(?:要|需|能|幫我|可以)?(?:改動?|補上?|修訂?|更新|調整|填寫)\s*(?!寫提示詞)([^，。！？\n]{1,32})|only (?:edit|change|update|add) ([^,.!\n]{1,45})/i.exec(current);
  const scope=only?.[1]||only?.[2]||'';
  const acceptanceOnly=/驗收|測例|acceptance|test cases|^A\d+\b/i.test(scope);
  const exceptionOnly=/例外|反例|edge cases|exceptions|^E\d+\b/i.test(scope);
  const narrow=scope && !acceptanceOnly && !exceptionOnly;
  const numbers={T:0,A:0,E:0,Q:0};
  for(const [,kind,n] of (source+'\n'+lines.join('\n')).matchAll(/(?:^|[\s🔵🟠])([TAEQ])(\d{1,6})\b/giu)){
    const key=kind.toUpperCase();
    numbers[key]=Math.max(numbers[key],Number(n));
  }
  function check(id,label,ok,kind,zh,en,number){
    checks.push({id,label,ok:!!ok});
    if(ok || !kind || unsupported)return;
    const body=local(zh,en);
    if(rows.some(r=>r.body.includes(body)))return;
    const prefix=kind==='Q'?'🟠':'🔵';
    const pending=kind==='Q'?'':local('待補｜','To fill — ');
    // Once tasks are numbered, only a known missing row can claim an ID.
    // A general reminder is not another task, nor an unrelated acceptance test.
    const note=kind!=='Q' && number===undefined && rows.some(r=>r.kind==='T');
    const tag=note?'':kind+(number??++numbers[kind])+' ';
    additions.push(prefix+' '+tag+pending+body);
  }

  if(/只(?:檢查|指出|列出|分析).{0,10}(?:少了什麼|缺漏|缺什麼|缺口|缺少)/.test(source)&&rows.some(r=>r.marker==='🟠'))
    return {checks:[{id:'gaps',label:'只列需求缺口',ok:true}],additions,warnings};
  const limited=scope.match(/^([TAE])(\d+)\b/i);
  if(limited){
    const tag=limited[1].toUpperCase(),n=Number(limited[2]);
    const exact=r=>r.kind===tag&&r.number===n;
    const complete=blue.some(r=>exact(r)&&!/^待定|^待查|^待確認|^TBD/i.test(r.body)&&
      (tag!=='A'||/→|=>|得到|顯示|預期|不變|expected|returns/i.test(r.body)));
    const outside=blue.some(r=>!exact(r));
    if(outside)warnings.push(local('草案含限改編號以外的項目。','The draft includes other items.'));
    check('scope',tag+n+' 限改範圍',complete&&!outside,rows.some(exact)?null:tag,
      '只補這一項，其他原文保持不變。','Fill only this item and preserve the rest.',n);
    return {checks,additions,warnings};
  }
  const data=applies(/\b(?:csv|xlsx?|excel|datasets?|records?|rows?|columns?|spreadsheets?)\b|資料表|資料集|資料清理|資料分析|資料欄位|每列|每筆|重複列|名冊|名單|欄位對應|匯入資料|清理資料/i);
  const ui=applies(/介面|按鈕|視窗|表單|網頁|畫面|螢幕|輸入框|選單|\b(?:ui|button|screen|form|web page)\b/i);
  const writing=applies(/摘要|導覽|公告|講稿|說明文|文案|讀者|信件|寫信|文章|教學|簡報|手冊|解說|\b(?:summary|article|brief|guide|letter|essay)\b/i);
  const timed=applies(/截止|逾時|超時|限時|到期|期限|倒數|時限|\d+\s*(?:秒|分鐘|小時)內|deadline|timeout|time limit|countdown/i);
  const threshold=applies(/上限|下限|臨界|門檻|不超過|至少\s*\d|最多\s*\d|threshold|at most|at least|maximum|minimum/i);
  const role=applies(/角色|權限|訪客|管理員|使用者|一般會員|\b(?:users?|admin|guest|permissions?|roles?)\b/i);
  const dependent=applies(/相依|依賴|依據.{0,8}(?:資料|附件)|上游|同步資料|資料來源|外部資料|附件|來源檔|depends? on|attachment|upstream|data source/i);
  const brownfield=applies(/不破壞(?:既有|現有)|保留既有|既有(?:介面|行為|契約)|舊版相容|向下相容|without breaking|backward compatib|preserve existing|invariants?/i);
  const loop=precedenceLoop(source)?.join(' → ');
  const conflict=!!loop||applies(/互斥|矛盾|限制.{0,4}衝突|衝突.{0,4}限制|conflicting requirements|contradictory/i) ||
    (applies(/(?:每列|每筆|所有列|全部列).{0,6}(?:保留|不刪)|保留.{0,5}(?:每列|所有列)|keep (?:all|every) rows?/i) &&
     applies(/合併重複|重複.{0,8}合成|移除重複|刪除重複|remove duplicates|deduplicate/i)) ||
    (applies(/(?:保留|維持).{0,10}(?:不改|原樣|不變)|keep.{0,24}unchanged/i) &&
     applies(/重寫|改寫|縮短|rewrite|shorten/i)) ||
    (applies(/只讀|唯讀|不改檔|不寫入|read-?only/i) &&
     applies(/寫入檔案|修改檔案|直接覆寫|write to (?:the )?files?|modify (?:the )?files?/i)) ||
    (applies(/完全離線|限離線|不連網|offline only|no network/i) &&
     applies(/呼叫外部\s*API|連網取得|call external API|fetch from (?:the )?internet/i));
  const observed=/交付|表達|滿足|可見|若以|驗收例|預期|恰好|合格|應能|須有|應有|應得|應顯示|應列|→|=>|->|顯示|看到|看見|得到|應為|等於|相同|一致|不變|出現|能(?:夠)?(?:說|找|辨|列|做|讀|查|指出|回答|確認|完成|分辨)|可(?:說出|讀取|查到|找出|回答|見|辨識|指出)|應有|共計|應得|合計|只剩|保留|輸出|傳回|收到|可見|會有|\b(?:shows?|returns?|sees?|yields?|equals?|remains?|outputs?|can identify|can find)\b/i;
  const accepted=blue.filter(r=>r.kind!=='E' && r.kind!=='T' && observed.test(r.body) &&
    (r.kind==='A'||/驗收|例如|範例|輸入|當|後|時|若|讀者|→|->|=>|\b(?:when|given|example|then|reader|after)\b/i.test(r.body)));
  const normal=accepted.length>0;
  const tasks=[...new Set(blue.filter(r=>r.kind==='T').map(r=>r.number))];
  for(const n of tasks)numbers.A=Math.max(numbers.A,n);
  const deliverable=blue.some(r=>r.kind!=='A' && r.kind!=='E' &&
    !/^(?:任務|交付|需求|規格|目標|task|deliverable)[：: ]*$/i.test(r.body) &&
    (r.kind==='T'||/交付|產出|建立|提供|製作|改成|改為|生成|整理|撰寫|改寫|匯出|輸出|工具|程式|摘要|報告|清單|圖表|\b(?:create|deliver|build|write|export|report|chart|produce|generate|provide)\b/i.test(r.body)));
  const edge=blue.some(r=>r.kind==='E' || /例外|反例|失敗|無法|缺漏|缺值|重複|不存在|無權|逾時|錯誤|無效|未提供|超出|空白|異常|不合格|\b(?:if missing|duplicate|invalid|failure|denied|unavailable|empty|error)\b/i.test(r.body));
  if(!acceptanceOnly && !exceptionOnly){
    if(narrow){
      check('scope','限改範圍',!!text && (has(/其他.{0,8}(?:不動|不變|保留|照舊)|其餘|原樣|只改|僅改|unchanged|only (?:edit|change)/i) || text.includes(scope)),
        'T','限改指定部分，其餘原樣保留。','Change only the requested part and preserve everything else.');
    }else{
      check('task','任務與交付',deliverable,'T',
        data?'要從哪些原始資料交付什麼結果？':ui?'使用者要在哪個畫面完成什麼操作？':writing?'要給誰閱讀，交付哪種文字成品？':'要完成什麼，最後交付什麼？',
        data?'Which source data and output are required?':ui?'What should the user accomplish on screen?':writing?'Who will read the text and what form should it take?':'What outcome and deliverable are required?');
      if(role)check('role','使用者與權限',has(/角色|權限|訪客|管理員|使用者|會員|\b(?:users?|admin|guest|permissions?|roles?)\b/i),'T',
        '誰可以做哪些操作，哪些操作受限？','Who can perform each action and which actions are restricted?');
      if(data)check('fields','資料欄位',has(/欄位|欄名|[A-Z]欄|表頭|欄目|欄為|欄包含|欄分別|欄有|\b(?:fields?|columns?|headers?)\b/i),'T',
        '來源有哪些必要欄位，結果要列出哪些欄位？','Which input fields are required and which fields appear in the result?');
      if(brownfield)check('invariants','既有不變量',has(/不變量|既有(?:介面|行為|測試|格式|契約)|舊版相容|向下相容|不破壞|原樣保留|unchanged|invariants?|backward compatib|existing (?:tests?|behavior|api|format|interface)/i),'T',
        '哪些既有介面、資料格式或測試不可破壞？','Which existing interfaces, formats, or tests must remain unchanged?');
    }
  }
  if(!narrow && !exceptionOnly){
    // An unnumbered example cannot prove coverage of another numbered task.
    if(!acceptanceOnly && tasks.length){
      for(const n of tasks){
        const paired=accepted.some(r=>r.kind==='A'&&r.number===n);
        const available=!rows.some(r=>r.kind==='A' && r.number===n);
        check(tasks.length===1?'acceptance':'acceptance-'+n,'T'+n+' 可觀察的驗收結果',paired,'A',
          'T'+n+' 的'+(data?'有效資料對應哪一列結果？':ui?'操作完成後畫面會顯示什麼？':writing?'讀者應能說出哪個重點或做對哪件事？':'具體輸入、操作和可觀察結果各是什麼？'),
          'For T'+n+', '+(data?'what result should one valid record produce?':ui?'what should be visible after the action?':writing?'what should the reader be able to explain or do?':'what input, action and visible result would demonstrate success?'),
          available?n:undefined);
      }
    }else check('acceptance','可觀察的驗收結果',normal,'A',
      data?'一筆有效資料會得到哪一列結果？':ui?'操作前畫面是什麼，完成操作後能看到什麼變化？':writing?'讀完後，讀者應能說出哪個重點或做對哪件事？':'給一個具體例子，完成後應該看到什麼結果？',
      data?'What exact result should one valid record produce?':ui?'What should be visible before and after the action?':writing?'What should the reader be able to explain or do?':'For one concrete example, what result should be visible?');
    if(ui)check('interface','介面回饋',normal && has(/畫面|螢幕|按鈕|介面|顯示|看見|看到|可見|screen|display|visible|button|shows?/i),normal?'A':null,
      '操作完成時畫面要顯示什麼？','What should be visible on screen after the action?');
  }
  if(!narrow){
    if(data){
      check('missing','缺值',has(/缺值|缺漏|缺少|缺欄|空白|空值|未填|留空|無值|missing|blank|null|empty/i),'E',
        '必要欄位缺值時，該筆資料在結果中如何呈現？','What should the result show when a required field is missing?');
      check('duplicates','重複資料',has(/重複|去重|同一筆|重覆|duplicate|repeated/i),'E',
        '怎樣算重複，遇到兩筆相同資料應看到什麼結果？','What counts as a duplicate and what result should two matching records produce?');
    }
    if(timed || threshold)check('boundary','臨界值與超限',has(/剛好|恰好|正好|臨界|等於|當下|當刻|前後|那一刻|exactly|at the limit|at the deadline|boundary/i) &&
      has(/超過|超出|超時|逾時|前後|之後|過期|截止後|晚於|超限|after|exceed|above|beyond/i),'E',
      timed?'剛好到期和逾時後各會看到什麼結果？':'恰好達到門檻和越過門檻時各會得到什麼結果？',
      timed?'What happens exactly at the deadline and immediately after it?':'What results are expected exactly at and just beyond the threshold?');
    if(dependent)check('dependency','來源相依與缺漏',has(/(?:來源|上游|附件|資料|檔案).{0,14}(?:缺|不可|不存在|未|無法|不在|中斷|失敗|過期|待查)|(?:缺少|找不到|無法讀取).{0,6}(?:資料|來源|附件|檔案)|unavailable|missing (?:source|attachment|file)|(?:source|attachment|file).{0,14}missing/i),'E',
      '需要哪份來源？若來源無法取得，哪些結果無法確認？','Which source is required and what remains unknown if it is unavailable?');
    if(!data && !timed && !threshold && !dependent && (ui || role || exceptionOnly || applies(/錯誤|失敗|異常|例外|反例|edge case|failure/i))){
      check('exception','例外情境與結果',edge,'E',
        ui?'操作失敗時畫面會顯示什麼，原有內容會怎樣？':role?'沒有權限時可看到什麼結果？':'哪種情況不符合要求，會看到什麼結果？',
        ui?'What should users see and what happens to their input if the action fails?':role?'What should a user without permission see?':'Which case fails the requirement and what should be observable?');
    }
    const addresses=body=>{
      if(!/衝突|互斥|矛盾|擇一|優先|取捨|放寬|不能同時|無法同時|哪項可以調整|conflict|priorit|relax|which requirement/i.test(body))return false;
      return !loop||loop.split(' → ').every(name=>body.includes(name));
    };
    if(conflict && !acceptanceOnly && !exceptionOnly)check('conflict','限制衝突已列出',
      resolved.some(q=>q.answer?.trim()&&addresses(q.body))||rows.some(r=>r.marker==='🟠'&&addresses(r.body)),'Q',
      loop?'先後限制衝突，'+loop+'，會要求同一項早於自己。保留全部時無解，哪條可以調整？｜建議 先保留全部並回報無解｜替代 指定要改的順序後再核對':'限制可能無法同時滿足。都先保留，若必須取捨，哪項可以調整？',
      loop?'Ordering conflict '+loop+'. No valid order exists. Which requirement could change?':'The constraints may conflict. Keep both for now. Which one could change if needed?');
  }

  const tech=/\b(?:React|Vue|Angular|Next\.js|Python|Node\.js|SQLite|PostgreSQL|Redis|Docker|TypeScript|JavaScript|FastAPI|Flask)\b|資料庫|框架|演算法|技術棧|快取|實作步驟|技術選型|正則(?:表達式)?|雜湊|implementation plan|regex|hashing/gi;
  const specified=new Set((requested.match(tech)||[]).map(t=>t.toLowerCase()));
  if(blue.some(({body})=>/建議|採用|改用|使用|選用|實作|架構|步驟|技術選型|以|用|\b(?:use|using|with|implement|recommend|stack|plan)\b/i.test(body) &&
      (body.match(tech)||[]).some(t=>!specified.has(t.toLowerCase())))){
    warnings.push(local('草案可能多指定了實作方式。請核對是否屬於原有硬限制。','The draft may introduce an implementation choice. Check whether the original requirements mandate it.'));
  }
  if(unsupported && checks.some(c=>!c.ok))warnings.push('本機待補欄支援繁中與英文。其他語言保留原稿，請依檢查項目核對。');
  return {checks,additions,warnings};
}

// Restrict inference to short affirmative precedence statements. No guessing
// from negations, alternatives or general discussion of a schedule.
function precedenceLoop(text){
  const edges=new Map();
  for(const fragment of text.split(/[、，,。；;\n.]+/u)){
    const s=fragment.trim();
    if(!s||s.length>72||/不|否|或|若|假如|比如|可能|例如|如果|when|not|unless|either/i.test(s))continue;
    const m=s.match(/^([\p{L}\d_-]{1,24}?)\s*(?:必須|應該|需|要|必須要)?\s*(?:比\s*([\p{L}\d_-]{1,24})\s*早|(?:早於|先於|(?:must )?precede(?:s)?)\s*([\p{L}\d_-]{1,24}))$/iu);
    if(!m)continue;
    if(edges.size>=128)return null;
    if(!edges.has(m[1]))edges.set(m[1],new Set());
    edges.get(m[1]).add(m[2]??m[3]);
  }
  const done=new Set(),path=[];
  function visit(n){
    if(done.has(n))return null;
    if(path.includes(n))return [...path.slice(path.indexOf(n)),n];
    path.push(n);
    for(const child of edges.get(n)??[]){
      const loop=visit(child);
      if(loop)return loop;
    }
    path.pop();
    done.add(n);
    return null;
  }
  for(const n of edges.keys()){
    const loop=visit(n);
    if(loop)return loop;
  }
  return null;
}
