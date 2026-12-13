import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {nightly} from '../src/nightly-adapter.mjs';

function state(changes={}) {
  let current;
  const env={
    Z:{},Qa:{},ai:'codex',s:1,Ct:1,ve:'/project',ce:1,S:1,ii:1,ci:1,m:'server',Rt:[],gu:false,h:[],
    grillRows:rows=>rows,C:{latestRun:{status:'completed',runId:5}},
    Vp:'',la:0,Ce:{},Zc:null,el:null,Vl:null,Ee:null,De:null,Ae:null,_u:'native',
    c:true,_:null,ui:false,Ht:false,Ja:false,j:false,sl:{},pr:new Set(),Qo:false,
    zt:false,O:false,pi:false,H:[],B:[],z:false,Mn:[],Nn:[],Pn:[],In:[],Ho:false,
    Ou:false,Ma:false,R:false,P:false,I:false,k:'idle',...changes,
    useGrillSpecLocal(_react,_form,value){current=value}
  };
  vm.runInNewContext(nightly.bridge,env);
  return current;
}

test('Nightly 編輯佇列訊息、凍結、附件或處理中不可套用上一回合',()=>{
  assert.equal(state().ready,true);
  assert.equal(state().run,5);
  for(const change of [{Ht:true},{sl:{freezesEditor:true}},{H:[1]},{k:'connecting'},{k:'running'},
    {C:{latestRun:{status:'failed',runId:6}}}])assert.equal(state(change).ready,false);
  assert.equal(state({C:{latestRun:{status:'running',runId:6}}}).run,null);
  assert.equal(state().native,'native');
  assert.equal(state({Vp:'文字'}).native,null);
});

test('有草稿可獨立建議，未完成回合、待答問題與編輯舊佇列不混用',()=>{
  for(const change of [{ve:null},{gu:true},{k:'running',C:{latestRun:{status:'running',runId:6}}},{C:{latestRun:{status:'failed'}}}]){
    assert.ok(state({...change,Vp:'幫我看一下'}).ready);
  }
  for(const change of [{Ht:true},{Rt:[1]},{Qo:true},{zt:true},{j:true},{pi:true},{O:true},{c:false}]){
    assert.equal(state({...change,Vp:'幫我看一下'}).ready,false);
  }
});
