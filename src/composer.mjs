import {createPreview} from './preview.mjs';

// The editor is T3's own controlled Tiptap field. Only T3 can apply a change.
// No clipboard, global keyboard listener, or persisted prompt text.
function currentQuestion(state) {
  const {history:entries=[],rows,run,thread}=state;
  if (rows && (rows.length || run)) {
    // T3's quiet prompt history omits assistant text. A completed answer
    // may be followed by bookkeeping checkpoints in this same run.
    let i=rows.length-1;
    while(i>=0 && rows[i].item?.type==='checkpoint' &&
          rows[i].item.runId===run && rows[i].sourceThreadId===thread) i--;
    const row=rows[i];
    const item=row?.item;
    if (!thread || !run || row?.sourceThreadId!==thread || item?.runId!==run ||
        item.type!=='assistant_message' || item.streaming!==false ||
        (item.phase!==undefined && item.phase!=='final_answer') || item.delivery==='async' ||
        item.attachments?.length || !item.text) return null;
    return item.text;
  }
  return rows?.length===0 && !run && !entries.length ? '' : null;
}
// Only an explicit rebuild may consult an already sent user message.
// Never fall back to an earlier subject if the latest one is ambiguous.
function previousMessage({thread,rows}) {
  if(!thread || !Array.isArray(rows))return null;
  const row=rows.findLast(r=>r.item?.type==='user_message');
  const msg=row?.item;
  if(row?.sourceThreadId!==thread || !msg?.messageId || !msg.runId ||
      msg.senderThreadId || msg.scheduledTaskId || msg.linkedSender || msg.workflowScript || msg.idleCompaction ||
      (msg.createdBy && msg.createdBy!=='user') || msg.streaming || msg.delivery==='async' || msg.attachments?.length!==0 ||
      typeof msg.text!=='string')return null;
  return msg;
}

// Open panels of conversations not on screen, in memory only, until T3 reloads.
// ponytail: at most 8; the oldest is dropped and its request aborted. Raise the cap if needed.
const parked=new Map();
const keyOf=c=>JSON.stringify([c.scope,c.thread,c.project]);
export function attach(form,send) {
  const doc = form.ownerDocument;
  const host = form.querySelector('[data-chat-composer-body]');
  if (!host) return null;
  const controller = new AbortController();
  const on = (node,type,fn,capture=false) => node.addEventListener(type,fn,{capture,signal:controller.signal});
  const el = (tag,cls,label='') => {
    const n = doc.createElement(tag); n.className = 'gs-'+cls; n.textContent = label;
    if (tag === 'button') n.type='button';
    return n;
  };
  const bar = el('div','bar');
  const rebuild = el('button','rebuild','智慧重建');
  const settings=el('button','settings');
  const group=el('div','group');
  group.append(rebuild,settings);
  bar.append(group);
  host.append(bar);
  let ctx=null, composing=false, proposal=null, waiting=null;
  const editor = () => host.querySelector('[data-testid="composer-editor"]');
  const updateButton = () => {
    const disabled=composing || !ctx?.ready || !ctx.draft?.trim();
    if(disabled!==rebuild.disabled)rebuild.disabled=disabled;
  };
  const clear = () => {
    smart.reset();
    proposal=waiting=null;
  };
  const valid = () => {
    const node=editor();
    if (!ctx || !ctx.ready || composing || !node || !node.isContentEditable ||
        node.getAttribute('aria-readonly')==='true' ||
        ctx.draft !== ctx.ref.current || ctx.native != null || ctx.files.some(r=>r.current?.length)) return false;
    // Tiptap stores hard breaks as <br> or separate paragraphs. Its
    // readSnapshot and controlled value agree even when textContent omits LF.
    const snap=ctx.read();
    return snap.value===ctx.draft && !snap.contextIds.length;
  };
  const refresh = () => {clear();updateButton()};
  const staleSource=()=>{
    if(!proposal)return false;
    const latest=previousMessage(ctx);
    return proposal.messageId!==latest?.messageId || proposal.runId!==latest?.runId ||
      proposal.previous!==latest?.text;
  };
  const bound={host,settings,rebuild,close:()=>{clear();editor()?.focus()},
    valid:()=>!!proposal && valid() && proposal.node===editor() &&
      proposal.draft===ctx.draft && !staleSource(),
    replace:value=>{
      const draft=ctx.draft;
      clear();
      return ctx.replace(0,draft.length,value,{expectedText:draft});
    }
  };
  let smart=createPreview({el,send,...bound});
  // Leaving a conversation keeps its open panel, request included, off screen.
  function leave(){
    if(proposal && !smart.box.hidden){
      smart.bind({valid:()=>true,close(){},replace:()=>false});
      parked.set(keyOf(ctx),{smart,proposal,ctx:waiting??ctx});
      if(parked.size>8){const [key,old]=parked.entries().next().value;parked.delete(key);old.smart.dispose()}
      smart=createPreview({el,send,...bound});
    }else smart.dispose();
    proposal=waiting=null;
    composing=false;
  }
  // Show it again only over the same draft. Rebind checks to the current editor.
  function enter(next){
    const key=keyOf(next),saved=parked.get(key);
    if(!saved)return false;
    parked.delete(key);
    if(saved.proposal.draft!==next.draft){saved.smart.dispose();return false}
    smart.dispose();smart.box.remove();
    smart=saved.smart;
    smart.bind(bound);
    smart.hold(true);
    proposal=saved.proposal;
    waiting=saved.ctx;
    settle(next);
    return true;
  }
  // T3 may first report a partly loaded conversation. Until it is ready with
  // its messages, only a draft change drops the panel; results, applying and
  // new requests wait. Then it is the baseline and the stale rule applies.
  function settle(next){
    ctx=next;
    if(proposal.draft!==next.draft)return refresh();
    proposal.node=editor();
    const asked=rows=>!!rows?.some(r=>r.item?.type==='user_message');
    // T3 reports only a completed latest run. Its rows show the parked one has loaded.
    if(next.ready && Array.isArray(next.rows) && (asked(next.rows)||!asked(waiting.rows)) &&
        (!waiting.run||next.run||next.rows.some(r=>r.item?.runId===waiting.run))){
      waiting=null;
      // A panel opened before any message loaded has none to go stale.
      if(proposal.messageId===undefined){
        const latest=previousMessage(next);
        Object.assign(proposal,{messageId:latest?.messageId,runId:latest?.runId,previous:latest?.text});
      }
      if(staleSource())return refresh();
      smart.hold(false);
    }
    updateButton();
  }
  for(const button of [rebuild,settings])on(button,'mousedown',e=>e.preventDefault());
  function begin(optionsOnly){
    clear();
    if(!ctx||composing||(!optionsOnly&&(!valid()||!ctx.draft.trim())))return;
    const source=previousMessage(ctx);
    proposal={draft:ctx.draft,node:editor(),
      messageId:source?.messageId,runId:source?.runId,previous:source?.text};
    smart.start(ctx,source,optionsOnly);
  }
  on(settings,'click',()=>{
    if(smart.toggleOptions())return;
    if(smart.configuring)clear();
    else begin(true);
  });
  on(rebuild,'click',()=>{
    if(!smart.box.hidden&&proposal)return smart.run();
    begin(false);
  });
  const edit=(event,fn,cap=true)=>on(host,event,e=>{if(!smart.box.contains(e.target))fn()},cap);
  edit('compositionstart',()=>{composing=true;clear();updateButton()},true);
  edit('compositionend',()=>{composing=false;refresh()},true);
  edit('beforeinput',clear,true);
  edit('paste',clear,true);
  on(host,'keydown',e=>{
    if(e.defaultPrevented || e.isComposing || composing || e.keyCode===229)return;
    if(smart.box.contains(e.target)){
      e.stopPropagation();
      if(!e.isComposing && e.key==='Escape'){e.preventDefault();clear();editor()?.focus()}
      else if(e.key==='Enter' && e.target.tagName==='INPUT')e.preventDefault();
      return;
    }
    // Tab, Esc and Enter belong to T3, including Suggest next, unless a rebuild is open.
    if(proposal && (e.key==='Escape' || (e.target===editor() && e.key==='Enter' && !e.shiftKey))) {
      e.preventDefault();e.stopPropagation();
      if(e.key==='Escape')clear();
    }
  },true);
  clear();updateButton();
  return {
    update(next){
      // Streamed rows only reset an open rebuild once a run completes.
      const same=ctx && ['scope','project','draft','ready','native','cursor','thread','run'].every(k=>next[k]===ctx[k]) &&
        ((next.history===ctx.history && next.rows===ctx.rows) ||
          (next.draft && (!next.run || currentQuestion(ctx)===currentQuestion(next))));
      if(!ctx || keyOf(ctx)!==keyOf(next)){
        if(ctx)leave();
        if(enter(next))return;
      }
      if(waiting)return settle(next);
      ctx=next;
      if(!same || staleSource())refresh();
    },
    destroy(){controller.abort();if(ctx)leave();clear();smart.dispose();smart.box.remove();bar.remove();ctx=null}
  };
}
export function useGrill(React,formRef,state) {
  const ui=React.useRef(null);
  React.useLayoutEffect(()=>{
    const form=formRef.current;
    if (ui.current?.form!==form || (form && !form.querySelector('.gs-bar'))) {
      ui.current?.view?.destroy();
      ui.current=form && {form,view:attach(form)};
    }
    ui.current?.view?.update(state);
  });
  React.useLayoutEffect(()=>()=>{ui.current?.view?.destroy();ui.current=null},[]);
}
