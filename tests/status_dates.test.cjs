'use strict';
// Run: TZ=America/Sao_Paulo node --test tests/status_dates.test.cjs
// Test the actual application JS with an isolated DOM, storage and RPC test double.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
process.env.TZ='America/Sao_Paulo';
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
function harness(){
 let now=new Date('2026-12-15T23:00:00-03:00').getTime();
 class Clock extends Date {
  constructor(...args){super(...(args.length?args:[now]))}
  static now(){return now}
 }
 const nodes=new Map(),storage=new Map(),events={};
 const node=id=>{
  if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',textContent:'',value:'',open:false,hidden:false,handlers:{},elements:{},classList:{toggle(){}},
   addEventListener(type,fn){this.handlers[type]=fn},
   showModal(){this.open=true},close(){this.open=false}});
  return nodes.get(id);
 };
 const context=vm.createContext({
  Date:Clock,console,structuredClone,JSON,Intl,URL,AbortSignal,location:{hash:''},
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  document:{getElementById:node,querySelectorAll:()=>[],addEventListener:(k,v)=>events[k]=v},
  window:{addEventListener:(k,v)=>events[k]=v},
  setInterval:fn=>events.tick=fn,setTimeout:()=>0,clearTimeout:()=>{},
  FormData:class{constructor(f){this.f=f}get(k){return this.f[k]??null}},
 });
 vm.runInContext(source,context);
 const run=code=>vm.runInContext(code,context);
 const localDate=(day,hour=23)=>{now=new Date('2026-12-'+String(day).padStart(2,'0')+'T'+String(hour).padStart(2,'0')+':00:00-03:00').getTime()};
 const seed=[
  {Cond_codigo:1,Cond_status:'PENDENTE',Cond_retorno:'2026-12-17'},
  {Cond_codigo:2,Cond_status:'EM ANDAMENTO',Cond_retorno:'2026-12-14'},
  {Cond_codigo:3,Cond_status:'FINALIZADO',Cond_retorno:'2026-12-17'},
  {Cond_codigo:4,Cond_status:'CANCELADO',Cond_retorno:'2026-12-17'},
  {Cond_codigo:5,Cond_status:'EM ANDAMENTO',Cond_retorno:null}
 ].map(x=>({...x,Cli_codigo:1,Cond_data:'2026-12-15',Cond_saida:'2026-12-14',Cond_unpecas:1,Cond_valortotal:50}));
 context.seed={Condicional:seed,Clientes:[{Cli_codigo:1,Cli_nome:'Teste'}],Produtos:[{Pro_codigo:1,Pro_descricao:'Teste',Pro_valor:50}],CondicionalItens:[]};
 run('data=structuredClone(seed);render()');
 return {node,run,events,localDate,storage,context};
}
test('Status em data civil local, inclusive quando UTC já é o dia seguinte',()=>{
 const h=harness();
 for(const [day,expected] of [[15,'EM ANDAMENTO'],[16,'EM ANDAMENTO'],[17,'ENTREGAR HOJE'],[18,'PENDENTE']]){
  h.localDate(day);
  assert.equal(h.run('today()'),'2026-12-'+day);
  assert.equal(h.run('conditionalStatus(data.Condicional[0])'),expected);
  assert.equal(h.run('conditionalStatus(data.Condicional[2])'),'FINALIZADO');
  assert.equal(h.run('conditionalStatus(data.Condicional[3])'),'CANCELADO');
  assert.equal(h.run('conditionalStatus(data.Condicional[4])'),'PENDENTE');
 }
});
test('Virada do dia, filtros, indicadores, sem escrita em registros',()=>{
 const h=harness();
 const before=h.run('JSON.stringify(data)');
 h.localDate(17);
 h.events.tick();
 assert.equal(h.node('stat-due').textContent,1);
 assert.equal(h.node('stat-open').textContent,3);
 assert.equal(h.node('stat-overdue').textContent,2);
 assert.match(h.node('cond-rows').innerHTML,/status entregar-hoje.*?Entregar hoje/);
 assert.match(h.node('cond-rows').innerHTML,/Sem data de retorno/);
 h.run("filters.condicionais.status='ENTREGAR HOJE';renderCondRows()");
 assert.match(h.node('cond-rows').innerHTML,/data-id="1"/);
 assert.doesNotMatch(h.node('cond-rows').innerHTML,/data-id="[2345]"/);
 h.localDate(18);
 h.events.focus();
 assert.equal(h.node('stat-due').textContent,0);
 assert.equal(h.node('stat-overdue').textContent,3);
 assert.match(h.node('cond-rows').innerHTML,/Nenhum resultado/);
 assert.equal(h.run('JSON.stringify(data)'),before);
 assert.equal(h.storage.size,0);
});
test('Prévia e gravação preservam estados manuais e usam o CHECK existente',async()=>{
 const h=harness();
 const form=h.node('edit-form');
 form.elements={Cond_status:{value:'AUTOMATICO'},Cond_retorno:{value:'2026-12-17'}};
 h.run("editing={table:'Condicional',id:null,items:[{Pro_codigo:1,Coni_quantidade:1,Coni_valorunitario:50}],legacy:false};$('editor').open=true;updateStatusPreview()");
 assert.match(h.node('cond-status-preview').innerHTML,/Em andamento/);
 h.localDate(17);h.events.tick();
 assert.match(h.node('cond-status-preview').innerHTML,/Entregar hoje/);
 const payload={Cli_codigo:'1',Cond_data:'2026-12-15',Cond_saida:'2026-12-15',Cond_retorno:'2026-12-17',Cond_status:'AUTOMATICO',Cond_unpecas:'1',Cond_valortotal:'50'};
 h.context.payload=payload;
 assert.equal(h.run('getPayload("Condicional",payload).Cond_status'),'EM ANDAMENTO');
 assert.equal(h.run('getPayload("Condicional",{...payload,Cond_status:"FINALIZADO"}).Cond_status'),'FINALIZADO');
 assert.equal(h.run('getPayload("Condicional",{...payload,Cond_status:"CANCELADO"}).Cond_status'),'CANCELADO');
 assert.throws(()=>h.run('getPayload("Condicional",{...payload,Cond_retorno:""})'),/Informe a data prevista de retorno/);
 assert.throws(()=>h.run('getPayload("Condicional",{...payload,Cond_status:"PENDENTE"})'),/Selecione um status válido/);
 h.localDate(18);h.events.visibilitychange();
 assert.match(h.node('cond-status-preview').innerHTML,/Pendente/);
 assert.equal(h.run('getPayload("Condicional",payload).Cond_status'),'PENDENTE');
 h.run('editing.id=1');
 assert.equal(h.run('getPayload("Condicional",{...payload,Cond_retorno:"",Cond_status:"FINALIZADO"}).Cond_status'),'FINALIZADO');
 // Simula a gravação da condicional e itens pelo mesmo RPC usado em produção.
 h.localDate(17);
 h.run("mode='cloud';refreshSession=async()=>{};request=async(path,method,body)=>{globalThis.sent={path,method,body};return {condicional:{...body.p_cabecalho,Cond_codigo:99,Cond_itens_vinculados:true},itens:body.p_itens.map((i,n)=>({...i,Cond_codigo:99,Coni_codigo:n+1}))}}");
 await h.run('saveRecord("Condicional",null,getPayload("Condicional",payload))');
 assert.equal(h.run('sent.path'),'/rest/v1/rpc/stilo_salvar_condicional');
 assert.equal(h.run('sent.body.p_cabecalho.Cond_status'),'EM ANDAMENTO');
 assert.equal(h.run('sent.body.p_itens[0].Pro_codigo'),1);
 assert.equal(h.run('conditionalStatus(data.Condicional.find(r=>r.Cond_codigo===99))'),'ENTREGAR HOJE');
 h.localDate(18);
 assert.equal(h.run('conditionalStatus(data.Condicional.find(r=>r.Cond_codigo===99))'),'PENDENTE');
});
