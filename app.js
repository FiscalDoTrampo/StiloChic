'use strict';
const $=id=>document.getElementById(id);
const tables={Clientes:'Cli_codigo',Condicional:'Cond_codigo',Produtos:'Pro_codigo',CondicionalItens:'Coni_codigo'};
const baseTables=['Clientes','Condicional','Produtos'];
const emptyData=()=>({Clientes:[],Condicional:[],Produtos:[],CondicionalItens:[]});
const LOCAL='stilo-chic:v1:data',CONFIG='stilo-chic:v1:config',AUTH='stilo-chic:v2:session';
const openStatuses=['EM ANDAMENTO','ENTREGAR HOJE','PENDENTE'];
const closedStatuses=['FINALIZADO','CANCELADO'];
const statuses=[...openStatuses,...closedStatuses];
const statusNames={'PENDENTE':'Pendente','EM ANDAMENTO':'Em andamento','ENTREGAR HOJE':'Entregar hoje','FINALIZADO':'Finalizado','CANCELADO':'Cancelado'};
const editorStatuses=['AUTOMATICO',...closedStatuses];
const labels={clientes:'Clientes',condicionais:'Condicionais',produtos:'Produtos',configuracoes:'Configurações'};
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=escapeHTML;
const normal=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const money=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v)||0);
const displayDate=v=>v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split('-').reverse().join('/'):'—';
const today=()=>{const n=new Date();return [n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-')};
// Datas do PostgreSQL são dias civis (YYYY-MM-DD). Comparar as strings evita a conversão para UTC.
function conditionalStatus(row,day=today()){
 if(closedStatuses.includes(row.Cond_status))return row.Cond_status;
 const due=row.Cond_retorno;
 if(typeof due!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(due))return 'PENDENTE';
 return due>day?'EM ANDAMENTO':due===day?'ENTREGAR HOJE':'PENDENTE';
}
// O status do dia é derivado na interface. Mantém o CHECK já instalado no Supabase.
function storedConditionalStatus(row,day=today()){
 const status=conditionalStatus(row,day);
 return status==='ENTREGAR HOJE'?'EM ANDAMENTO':status;
}
let lastStatusDate=today();
let data=emptyData(), config={url:'',key:'',email:''}, session=null, refreshing=null, mode='local', schemaReady=true, schemaError='', page='condicionais', editing=null, working=false, error='', toastTimer;
const filters={condicionais:{q:'',status:''},clientes:{q:''},produtos:{q:''}};
function readLocal(){const raw=localStorage.getItem(LOCAL);if(!raw)return emptyData();const p=JSON.parse(raw);for(const table of baseTables){if(!Array.isArray(p[table]))throw Error('Arquivo local inválido.');}if(p.CondicionalItens==null)p.CondicionalItens=[];if(!Array.isArray(p.CondicionalItens))throw Error('Arquivo local inválido.');return p}
function persist(next){localStorage.setItem(LOCAL,JSON.stringify(next));data=next}
function toast(msg,bad=false){const el=$('toast');el.textContent=msg;el.className='toast'+(bad?' bad':'');el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4200)}
function updateMode(){ $('mode-label').textContent=({cloud:'Supabase conectado',local:'Modo de teste local',offline:'Supabase desconectado',connecting:'Conectando…'})[mode];$('mode-dot').classList.toggle('connected',mode==='cloud'); }
function setPage(next){if(!labels[next])next='condicionais';page=next;location.hash=next;document.querySelectorAll('[data-page]').forEach(el=>{if(el.dataset.page===next)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')});document.title='Stilo Chic · '+labels[next];render()}
function client(id){return data.Clientes.find(x=>String(x.Cli_codigo)===String(id))}
function product(id){return data.Produtos.find(x=>String(x.Pro_codigo)===String(id))}
function linkedItems(id){return data.CondicionalItens.filter(x=>String(x.Cond_codigo)===String(id))}
function writable(){if(mode==='offline'||mode==='connecting'){toast('Conecte-se ao Supabase antes de registrar informações.',true);setPage('configuracoes');return false}return true}
function tableStatus(v){return '<span class="status '+e(normal(v).replace(/[^a-z]+/g,'-'))+'">'+e(statusNames[v]||v||'—')+'</span>'}
function actions(table,id){return '<div class="actions"><button class="link-btn" data-action="edit" data-table="'+table+'" data-id="'+e(id)+'">Editar</button><button class="link-btn delete" data-action="delete" data-table="'+table+'" data-id="'+e(id)+'">Excluir</button></div>'}
function emptyRow(n,col,desc,table,icon){return '<tr><td class="empty" colspan="'+col+'"><div class="empty-mark" aria-hidden="true">'+icon+'</div><strong>'+e(n)+'</strong><p>'+e(desc)+'</p>'+(table?'<button class="btn secondary" data-action="new" data-table="'+table+'">Cadastrar agora</button>':'')+'</td></tr>'}
function pageHeader(title,desc,cta='',table=''){return '<div class="page-head"><div><h1>'+title+'</h1><p>'+desc+'</p></div>'+(cta?'<button class="btn primary" data-action="new" data-table="'+table+'">+ '+cta+'</button>':'')+'</div>'}
function searchBox(id,ph){return '<div class="search"><input id="'+id+'" type="search" aria-label="'+e(ph)+'" placeholder="'+e(ph)+'"></div>'}
function rowsCount(n){return n+' '+(n===1?'registro':'registros')}
function warning(){return (mode==='offline'||mode==='connecting'?'<div class="notice">Conecte-se ao Supabase em Configurações para consultar ou alterar registros.</div>':'')+(mode==='cloud'&&!schemaReady?'<div class="notice"><strong>Vínculo de produtos ainda indisponível.</strong> '+e(schemaError||'Execute a migração 0.2.0 no SQL Editor e atualize os dados.')+'</div>':'')+(error?'<div class="error screen-error" role="alert">'+e(error)+'</div>':'')}
function render(){updateMode();const el=$('content');
 if(page==='condicionais'){
  const opts=statuses;
  el.innerHTML=pageHeader('Condicionais','Acompanhe as peças enviadas e seus retornos.','Nova condicional','Condicional')+warning()+
  '<div class="stats conditional-stats"><div class="stat"><span>Total de condicionais</span><strong id="stat-total">0</strong></div><div class="stat"><span>Em aberto</span><strong id="stat-open">0</strong></div><div class="stat"><span>Entregar hoje</span><strong id="stat-due">0</strong></div><div class="stat"><span>Pendentes</span><strong id="stat-overdue">0</strong></div></div>'+
  '<section class="panel"><div class="toolbar">'+searchBox('cond-search','Buscar por cliente, código ou responsável')+'<select id="status-filter" aria-label="Filtrar por status"><option value="">Todos os status</option>'+opts.map(s=>'<option value="'+e(s)+'">'+e(statusNames[s]||s)+'</option>').join('')+'</select></div><div class="table-wrap"><table><thead><tr><th>Código / Cliente</th><th>Data</th><th>Saída</th><th>Retorno</th><th class="right">Peças</th><th class="right">Valor total</th><th>Status</th><th class="right">Ações</th></tr></thead><tbody id="cond-rows"></tbody></table></div><div class="table-footer" id="cond-count"></div></section>';
  $('cond-search').value=filters.condicionais.q;$('status-filter').value=filters.condicionais.status;renderCondRows();
  $('cond-search').addEventListener('input',ev=>{filters.condicionais.q=ev.target.value;renderCondRows()});
  $('status-filter').addEventListener('change',ev=>{filters.condicionais.status=ev.target.value;renderCondRows()});
 }else if(page==='clientes'){
  el.innerHTML=pageHeader('Clientes','Cadastre e consulte as clientes da loja.','Nova cliente','Clientes')+warning()+'<section class="panel"><div class="toolbar">'+searchBox('cli-search','Buscar por nome, código ou telefone')+'</div><div class="table-wrap"><table><thead><tr><th>Código</th><th>Nome</th><th>Telefone / WhatsApp</th><th class="right">Ações</th></tr></thead><tbody id="cli-rows"></tbody></table></div><div class="table-footer" id="cli-count"></div></section>';
  $('cli-search').value=filters.clientes.q;renderCliRows();$('cli-search').addEventListener('input',ev=>{filters.clientes.q=ev.target.value;renderCliRows()});
 }else if(page==='produtos'){
  el.innerHTML=pageHeader('Produtos','Cadastre e consulte os produtos da loja.','Novo produto','Produtos')+warning()+'<section class="panel"><div class="toolbar">'+searchBox('prod-search','Buscar por código ou descrição')+'</div><div class="table-wrap"><table><thead><tr><th>Código</th><th>Descrição</th><th class="right">Valor</th><th class="right">Ações</th></tr></thead><tbody id="prod-rows"></tbody></table></div><div class="table-footer" id="prod-count"></div></section>';
 $('prod-search').value=filters.produtos.q;renderProdRows();$('prod-search').addEventListener('input',ev=>{filters.produtos.q=ev.target.value;renderProdRows()});
 }else renderSettings();
}
function renderCondRows(day=today()){if(!$('cond-rows'))return;
 const counts=Object.fromEntries(statuses.map(s=>[s,0]));
 for(const x of data.Condicional)counts[conditionalStatus(x,day)]++;
 $('stat-total').textContent=data.Condicional.length;
 $('stat-open').textContent=openStatuses.reduce((n,s)=>n+counts[s],0);
 $('stat-due').textContent=counts['ENTREGAR HOJE'];
 $('stat-overdue').textContent=counts.PENDENTE;
 const f=filters.condicionais;const result=data.Condicional.filter(x=>(!f.status||conditionalStatus(x,day)===f.status)&&normal([x.Cond_codigo,client(x.Cli_codigo)?.Cli_nome,x.Cond_responsavel,x.Cond_entrega].join(' ')).includes(normal(f.q))).sort((a,b)=>String(b.Cond_data).localeCompare(String(a.Cond_data))||Number(b.Cond_codigo)-Number(a.Cond_codigo));
 $('cond-rows').innerHTML=result.length?result.map(x=>'<tr><td><span class="cell-main">'+e(client(x.Cli_codigo)?.Cli_nome||'Cliente #'+x.Cli_codigo)+'</span><span class="cell-sub">#'+e(x.Cond_codigo)+(x.Cond_itens_vinculados?' · '+linkedItems(x.Cond_codigo).length+' produto(s)':' · Histórico manual')+'</span></td><td>'+displayDate(x.Cond_data)+'</td><td>'+displayDate(x.Cond_saida)+'</td><td>'+(x.Cond_retorno?displayDate(x.Cond_retorno):'<span class="muted">Sem data de retorno</span>')+'</td><td class="right">'+e(x.Cond_unpecas)+'</td><td class="right cell-main">'+money(x.Cond_valortotal)+'</td><td>'+tableStatus(conditionalStatus(x,day))+'</td><td>'+actions('Condicional',x.Cond_codigo)+'</td></tr>').join(''):emptyRow(f.q||f.status?'Nenhum resultado':'Nenhuma condicional cadastrada',8,f.q||f.status?'Tente alterar a busca ou os filtros.':'Cadastre uma condicional para começar a controlar as saídas.',f.q||f.status?null:'Condicional','▤');
 $('cond-count').textContent=rowsCount(result.length)+(f.q||f.status?' de '+data.Condicional.length:'');
}
function renderCliRows(){if(!$('cli-rows'))return;const q=filters.clientes.q;const result=data.Clientes.filter(x=>normal([x.Cli_codigo,x.Cli_nome,x.Cli_numero].join(' ')).includes(normal(q))).sort((a,b)=>String(a.Cli_nome).localeCompare(String(b.Cli_nome),'pt-BR'));
 $('cli-rows').innerHTML=result.length?result.map(x=>'<tr><td>'+e(x.Cli_codigo)+'</td><td class="cell-main">'+e(x.Cli_nome)+'</td><td>'+e(x.Cli_numero||'—')+'</td><td>'+actions('Clientes',x.Cli_codigo)+'</td></tr>').join(''):emptyRow(q?'Nenhum resultado':'Nenhuma cliente cadastrada',4,q?'Tente pesquisar outro nome ou telefone.':'Adicione a primeira cliente para iniciar o cadastro. ',q?null:'Clientes','◉');
 $('cli-count').textContent=rowsCount(result.length)+(q?' de '+data.Clientes.length:'');
}
function renderProdRows(){if(!$('prod-rows'))return;const q=filters.produtos.q;const result=data.Produtos.filter(x=>normal([x.Pro_codigo,x.Pro_descricao].join(' ')).includes(normal(q))).sort((a,b)=>String(a.Pro_descricao).localeCompare(String(b.Pro_descricao),'pt-BR'));
 $('prod-rows').innerHTML=result.length?result.map(x=>'<tr><td>'+e(x.Pro_codigo)+'</td><td class="cell-main">'+e(x.Pro_descricao)+'</td><td class="right">'+money(x.Pro_valor)+'</td><td>'+actions('Produtos',x.Pro_codigo)+'</td></tr>').join(''):emptyRow(q?'Nenhum resultado':'Nenhum produto cadastrado',4,q?'Tente pesquisar outra descrição.':'Cadastre produtos para consulta de preços.',q?null:'Produtos','▤');
 $('prod-count').textContent=rowsCount(result.length)+(q?' de '+data.Produtos.length:'');
}
function renderSettings(){
 const el=$('content');const connected=mode==='cloud', busy=mode==='connecting';
 el.innerHTML=pageHeader('Configurações','Gerencie o acesso ao Supabase e os backups.')+warning()+
 '<div class="settings-grid"><section class="panel"><div class="panel-title"><div><h2>Banco de dados</h2><p>Conexão e sessão do usuário.</p></div><span class="status '+(connected?'finalizado':'pendente')+'">'+(connected?'Conectado':busy?'Conectando':mode==='local'?'Teste local':'Desconectado')+'</span></div><div class="settings-body">'+
 '<p class="notice '+(connected?'success-note':'')+'">'+(connected?'Sua sessão será mantida neste navegador. A senha não é armazenada.':mode==='local'?'O modo local é exclusivo para testes. Os dados reais ficam no Supabase.':'Sua configuração permanece salva. Entre novamente apenas se a sessão expirar ou for encerrada.')+'</p>'+
 '<form id="connection-form"><div class="form-grid"><label class="wide">URL do projeto Supabase<input id="project-url" type="url" placeholder="https://seu-projeto.supabase.co" value="'+e(config.url)+'" '+(connected||busy?'readonly':'')+'></label><label class="wide">Chave pública (publishable ou anon)<input id="project-key" type="password" autocomplete="off" placeholder="Chave pública do projeto" value="'+e(config.key)+'" '+(connected||busy?'readonly':'')+'><span class="hint">Nunca utilize a chave secret, service_role ou senha do banco.</span></label></div>'+
 (connected?'<div class="settings-actions"><button class="btn secondary" id="cloud-refresh" type="button">Atualizar dados</button><button class="btn secondary" id="cloud-disconnect" type="button">Sair da conta</button></div>':busy?'<p>Restaurando a sessão salva…</p>':'<div class="credentials"><h3>Entrar no Supabase</h3><div class="form-grid"><label>E-mail<input id="login-email" type="email" autocomplete="username" placeholder="Seu e-mail" value="'+e(config.email||'')+'"></label><label>Senha<input id="login-password" type="password" autocomplete="current-password" placeholder="Senha de acesso"></label></div><div class="settings-actions"><button class="btn primary" type="submit" id="cloud-connect">Conectar e lembrar sessão</button>'+(session?'<button class="btn secondary" id="cloud-retry" type="button">Tentar reconectar</button>':'')+'</div></div>')+
 '<div class="settings-status" id="connection-status" role="status"></div></form></div></section>'+
 '<section class="panel"><div class="panel-title"><div><h2>Backup</h2><p>Exportar registros carregados, incluindo itens vinculados, em JSON.</p></div><button class="btn secondary" id="export-data" type="button" '+(!connected&&mode!=='local'?'disabled':'')+'>Exportar backup</button></div></section></div>';
 $('connection-form').addEventListener('submit',connect);
 $('cloud-disconnect')?.addEventListener('click',disconnect);
 $('cloud-retry')?.addEventListener('click',restoreCloud);
 $('cloud-refresh')?.addEventListener('click',async()=>{if(working)return;working=true;try{await reloadCloud();render();toast('Dados atualizados.')}catch(err){toast(err.message,true)}finally{working=false}});
 $('export-data').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({version:2,exportedAt:new Date().toISOString(),...data},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='stilo-chic-backup-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast('Backup exportado.')});
}
function field(label,key,type='text',value='',attrs='',wide=false){return '<label class="'+(wide?'wide':'')+'"><span>'+label+'</span><input name="'+key+'" type="'+type+'" value="'+e(value)+'" '+attrs+'></label>'}
const required=' <span class="required">*</span>';
function openEditor(table,id){if(working||!writable())return;
 const row=id==null?null:data[table].find(x=>String(x[tables[table]])===String(id));if(id!=null&&!row){toast('Registro não encontrado.',true);return}
 if(table==='Condicional'&&!data.Clientes.length){toast('Cadastre uma cliente antes de criar a condicional.',true);setPage('clientes');openEditor('Clientes');return}
 if(table==='Condicional'&&id==null&&mode==='cloud'&&!schemaReady){toast('Execute a migração 0.2.0 no Supabase antes de cadastrar uma nova condicional.',true);return}
 if(table==='Condicional'&&row?.Cond_itens_vinculados&&!schemaReady){toast('Não é possível editar os produtos até restabelecer o vínculo no banco.',true);return}
 editing={table,id:row?.[tables[table]]??null,legacy:table==='Condicional'&&!!row&&!row.Cond_itens_vinculados,items:table==='Condicional'&&row?linkedItems(row.Cond_codigo).map(i=>({Pro_codigo:i.Pro_codigo,Coni_quantidade:i.Coni_quantidade,Coni_valorunitario:i.Coni_valorunitario})):[]};const x=row||{};let body='';const names={Clientes:'cliente',Condicional:'condicional',Produtos:'produto'};
 $('dialog-title').textContent=(row?'Editar ':'Cadastrar ')+names[table];$('dialog-subtitle').textContent=row?'Código '+editing.id:'O código será gerado automaticamente.';
 if(table==='Clientes')body=field('Nome'+required,'Cli_nome','text',x.Cli_nome,'required maxlength="150" autocomplete="name"',true)+field('Telefone / WhatsApp','Cli_numero','tel',x.Cli_numero,'maxlength="30" autocomplete="tel"',true);
 if(table==='Produtos')body=field('Descrição'+required,'Pro_descricao','text',x.Pro_descricao,'required maxlength="200"',true)+field('Valor unitário (R$)'+required,'Pro_valor','number',x.Pro_valor??'0','required min="0" max="9999999999.99" step="0.01"',true);
 if(table==='Condicional'){
 const customerOpts=data.Clientes.slice().sort((a,b)=>String(a.Cli_nome).localeCompare(String(b.Cli_nome),'pt-BR')).map(c=>'<option value="'+e(c.Cli_codigo)+'" '+(String(c.Cli_codigo)===String(x.Cli_codigo)?'selected':'')+'>'+e(c.Cli_nome)+' (#'+e(c.Cli_codigo)+')</option>').join('');
 const state=closedStatuses.includes(x.Cond_status)?x.Cond_status:'AUTOMATICO';
 body='<label class="wide"><span>Cliente'+required+'</span><select name="Cli_codigo" required><option value="">Selecione uma cliente</option>'+customerOpts+'</select></label>'+
 field('Data'+required,'Cond_data','date',x.Cond_data||today(),'required')+
 '<label><span>Status'+required+'</span><select name="Cond_status" required>'+editorStatuses.map(s=>'<option value="'+e(s)+'" '+(state===s?'selected':'')+'>'+e(s==='AUTOMATICO'?'Automático pelo prazo':statusNames[s])+'</option>').join('')+'</select><span id="cond-status-preview" aria-live="polite"></span></label>'+
 field('Data de saída','Cond_saida','date',x.Cond_saida)+field('Data prevista de retorno'+(row?'':required),'Cond_retorno','date',x.Cond_retorno,row?'':'required')+
 '<div class="wide" id="items-editor"></div>'+
 '<div class="wide form-grid" id="cond-totals">'+
 field('Quantidade de peças','Cond_unpecas','number',x.Cond_unpecas??'0','required min="0" max="2147483647" step="1"')+
 field('Valor total (R$)','Cond_valortotal','number',x.Cond_valortotal??'0','required min="0" max="9999999999.99" step="0.01"')+'</div>'+
 field('Responsável','Cond_responsavel','text',x.Cond_responsavel,'maxlength="150"')+field('Entrega','Cond_entrega','text',x.Cond_entrega,'maxlength="150"')+
 '<label class="wide">Observação<textarea name="Cond_observacao" placeholder="Informações adicionais">'+e(x.Cond_observacao)+'</textarea></label>';
 }
 $('dialog-fields').innerHTML='<div class="form-grid">'+body+'</div>';if(table==='Condicional'){editing.manualTotals={quantity:x.Cond_unpecas??0,value:x.Cond_valortotal??0};renderItems();const form=$('edit-form');form.elements.Cond_status.addEventListener('change',()=>updateStatusPreview());form.elements.Cond_retorno.addEventListener('input',()=>updateStatusPreview());form.elements.Cond_retorno.addEventListener('change',()=>updateStatusPreview());updateStatusPreview();$('items-editor').addEventListener('click',itemClick);$('items-editor').addEventListener('change',itemChange);$('items-editor').addEventListener('input',itemInput);}$('form-error').hidden=true;$('editor').showModal();
}
function updateStatusPreview(day=today()){
 const el=$('cond-status-preview');if(!el)return;
 const form=$('edit-form'),choice=form.elements.Cond_status.value,due=form.elements.Cond_retorno.value;
 if(choice==='AUTOMATICO'&&!due){
  el.innerHTML=editing?.id==null?'<span class="hint">Informe a data de retorno.</span>':tableStatus('PENDENTE')+' <span class="hint">Sem data de retorno.</span>';
  return;
 }
 el.innerHTML=tableStatus(conditionalStatus({Cond_status:choice,Cond_retorno:due},day));
}
function refreshDateStatus(){
 const day=today();if(day===lastStatusDate)return;
 lastStatusDate=day;
 if(page==='condicionais')renderCondRows(day);
 if($('editor').open&&editing?.table==='Condicional')updateStatusPreview(day);
}
function canLink(){return mode==='local'||schemaReady}
function calcItems(items){
 let quantity=0,cents=0;
 for(const i of items){
  const q=Number(i.Coni_quantidade),v=Number(i.Coni_valorunitario);
  if(!String(i.Coni_quantidade).trim()||!String(i.Coni_valorunitario).trim()||!Number.isInteger(q)||q<=0||q>2147483647||!Number.isFinite(v)||v<0||v>9999999999.99||Math.abs(v*100-Math.round(v*100))>0.0001)throw Error('Confira as quantidades e os valores unitários dos produtos.');
  quantity+=q;cents+=q*Math.round(v*100);if(quantity>2147483647||!Number.isSafeInteger(cents)||cents>999999999999)throw Error('Quantidade ou total acima do limite permitido.');
 }
 return {quantity,cents};
}
function updateItemTotals(){
 const q=$('edit-form').elements.Cond_unpecas,v=$('edit-form').elements.Cond_valortotal;
 const manual=editing.legacy&&!editing.items.length;
 q.readOnly=v.readOnly=!manual;
 if(!manual){try{const t=calcItems(editing.items);q.value=t.quantity;v.value=(t.cents/100).toFixed(2)}catch{q.value='';v.value=''}}
 else{q.value=editing.manualTotals.quantity;v.value=editing.manualTotals.value}
}
function renderItems(){
 const el=$('items-editor'), items=editing.items, available=canLink();
 const options=(selected,index)=>data.Produtos.filter(p=>String(p.Pro_codigo)===String(selected)||!items.some((i,j)=>j!==index&&String(i.Pro_codigo)===String(p.Pro_codigo))).slice().sort((a,b)=>String(a.Pro_descricao).localeCompare(String(b.Pro_descricao),'pt-BR')).map(p=>'<option value="'+e(p.Pro_codigo)+'" '+(String(p.Pro_codigo)===String(selected)?'selected':'')+'>'+e(p.Pro_descricao)+' (#'+e(p.Pro_codigo)+')</option>').join('');
 el.innerHTML='<div class="items-head"><h3>Produtos da condicional</h3>'+(available?'<button class="btn secondary" type="button" data-item-action="add" '+(items.length>=data.Produtos.length?'disabled':'')+'>+ Produto</button>':'')+'</div>'+
 (editing.legacy&&!items.length?'<p class="hint">Registro antigo sem detalhamento. Os totais manuais serão preservados, a menos que você vincule produtos.</p>':'')+
 (!available?'<p class="hint">Execute a migração 0.2.0 no Supabase para vincular produtos.</p>':!data.Produtos.length?'<p class="hint">Cadastre os produtos na aba Produtos antes de vincular.</p>':'')+
 (items.length?'<div class="item-list">'+items.map((x,i)=>'<div class="item-row"><label class="item-product">Produto<select data-item-index="'+i+'" data-item-field="Pro_codigo" required>'+(!product(x.Pro_codigo)?'<option value="'+e(x.Pro_codigo)+'" selected>Produto não disponível #'+e(x.Pro_codigo)+'</option>':'')+options(x.Pro_codigo,i)+'</select></label><label>Qtd.<input data-item-index="'+i+'" data-item-field="Coni_quantidade" type="number" min="1" max="2147483647" step="1" required value="'+e(x.Coni_quantidade)+'"></label><label>Valor unitário (R$)<input data-item-index="'+i+'" data-item-field="Coni_valorunitario" type="number" min="0" max="9999999999.99" step="0.01" required value="'+e(x.Coni_valorunitario)+'"></label><button type="button" class="link-btn delete" data-item-action="remove" data-item-index="'+i+'" aria-label="Remover produto">Remover</button></div>').join('')+'</div>':'<div class="item-empty">Nenhum produto vinculado.</div>');
 updateItemTotals();
}
function itemClick(ev){
 const btn=ev.target.closest('[data-item-action]');if(!btn||!canLink()||working)return;
 if(btn.dataset.itemAction==='add'){
  if(editing.legacy&&!editing.items.length){const form=$('edit-form');editing.manualTotals={quantity:form.elements.Cond_unpecas.value,value:form.elements.Cond_valortotal.value}}
  const p=data.Produtos.find(p=>!editing.items.some(i=>String(i.Pro_codigo)===String(p.Pro_codigo)));
  if(!p){toast('Não há outros produtos disponíveis.',true);return}
  editing.items.push({Pro_codigo:p.Pro_codigo,Coni_quantidade:1,Coni_valorunitario:p.Pro_valor});
 }else if(btn.dataset.itemAction==='remove'){editing.items.splice(Number(btn.dataset.itemIndex),1)}
 renderItems();
}
function itemInput(ev){const el=ev.target;const i=editing.items[Number(el.dataset.itemIndex)];if(!i||!['Coni_quantidade','Coni_valorunitario'].includes(el.dataset.itemField))return;i[el.dataset.itemField]=el.value;updateItemTotals()}
function itemChange(ev){const el=ev.target;const i=editing.items[Number(el.dataset.itemIndex)];if(!i||el.dataset.itemField!=='Pro_codigo')return;const p=product(el.value);if(!p)return;i.Pro_codigo=p.Pro_codigo;i.Coni_valorunitario=p.Pro_valor;renderItems()}
function closeEditor(){if(!working)$('editor').close()}
function getPayload(table,form){const f=new FormData(form), val=k=>String(f.get(k)??'').trim(), opt=k=>val(k)||null;
 if(table==='Clientes'){if(!val('Cli_nome'))throw Error('Informe o nome da cliente.');return {Cli_nome:val('Cli_nome'),Cli_numero:opt('Cli_numero')}}
 if(table==='Produtos'){if(!val('Pro_descricao'))throw Error('Informe a descrição do produto.');return {Pro_descricao:val('Pro_descricao'),Pro_valor:Number(val('Pro_valor'))}}
 const cli=client(val('Cli_codigo'));if(!cli)throw Error('Selecione uma cliente válida.');
 const out={Cli_codigo:cli.Cli_codigo,Cond_data:val('Cond_data'),Cond_observacao:opt('Cond_observacao'),Cond_unpecas:Number(val('Cond_unpecas')),Cond_saida:opt('Cond_saida'),Cond_retorno:opt('Cond_retorno'),Cond_responsavel:opt('Cond_responsavel'),Cond_entrega:opt('Cond_entrega'),Cond_valortotal:Number(val('Cond_valortotal')),Cond_status:val('Cond_status')};
 if(out.Cond_saida&&out.Cond_retorno&&out.Cond_retorno<out.Cond_saida)throw Error('A data de retorno não pode ser anterior à saída.');
  if(editing.id==null&&!out.Cond_retorno)throw Error('Informe a data prevista de retorno.');
  if(!editorStatuses.includes(out.Cond_status))throw Error('Selecione um status válido.');
  out.Cond_status=storedConditionalStatus(out);
 if(!editing.items.length&&!editing.legacy)throw Error('Adicione pelo menos um produto à condicional.');
 if(editing.items.length){
  if(!canLink())throw Error('Atualize a estrutura do banco para vincular produtos.');
  const keys=new Set(editing.items.map(i=>String(i.Pro_codigo)));
  if(keys.size!==editing.items.length||editing.items.some(i=>!product(i.Pro_codigo)))throw Error('Selecione produtos existentes, sem repetir.');
  const t=calcItems(editing.items);out.Cond_unpecas=t.quantity;out.Cond_valortotal=t.cents/100;
 }
 return out;
}
async function saveRecord(table,id,payload){const key=tables[table];const isLinked=table==='Condicional'&&editing.items.length>0;
 if(mode==='cloud'){
  if(isLinked){
   await refreshSession();
   const result=await request('/rest/v1/rpc/stilo_salvar_condicional','POST',{p_codigo:id,p_cabecalho:payload,p_itens:editing.items.map(i=>({Pro_codigo:i.Pro_codigo,Coni_quantidade:Number(i.Coni_quantidade),Coni_valorunitario:Number(i.Coni_valorunitario)}))});
   if(!result?.condicional||!Array.isArray(result.itens))throw Error('O banco não confirmou a gravação dos itens. Atualize os dados antes de tentar novamente.');
   const item=result.condicional;data.Condicional=data.Condicional.filter(x=>String(x.Cond_codigo)!==String(item.Cond_codigo)).concat(item);
   data.CondicionalItens=data.CondicionalItens.filter(x=>String(x.Cond_codigo)!==String(item.Cond_codigo)).concat(result.itens);return;
  }
  const rows=await rest(table,id==null?'POST':'PATCH',id==null?'':key+'=eq.'+encodeURIComponent(id),payload);if(!Array.isArray(rows)||rows.length!==1)throw Error('O banco não confirmou a gravação. Confira as permissões RLS.');const item=rows[0];data[table]=data[table].filter(x=>String(x[key])!==String(item[key])).concat(item);return
 }
 if(mode!=='local')throw Error('Conecte-se ao Supabase antes de salvar.');
 const next=structuredClone(readLocal());if(table==='Condicional'&&!next.Clientes.some(x=>String(x.Cli_codigo)===String(payload.Cli_codigo)))throw Error('A cliente não existe mais.');
 const newId=t=>{const k=tables[t],raw=next._sequence||{};const n=Math.max(Number(raw[t]||0),...next[t].map(x=>Number(x[k])),0)+1;next._sequence={...raw,[t]:n};return n};
 if(isLinked){
  for(const i of editing.items)if(!next.Produtos.some(p=>String(p.Pro_codigo)===String(i.Pro_codigo)))throw Error('Um dos produtos foi excluído em outra aba.');
  payload.Cond_itens_vinculados=true;
 }
 let row;if(id==null){row={...payload,[key]:newId(table)};next[table].push(row)}
 else{const ix=next[table].findIndex(x=>String(x[key])===String(id));if(ix<0)throw Error('Registro não encontrado. Atualize a página.');row={...next[table][ix],...payload,[key]:id};next[table][ix]=row}
 if(isLinked){next.CondicionalItens=next.CondicionalItens.filter(x=>String(x.Cond_codigo)!==String(row.Cond_codigo));for(const i of editing.items)next.CondicionalItens.push({Coni_codigo:newId('CondicionalItens'),Cond_codigo:row.Cond_codigo,Pro_codigo:i.Pro_codigo,Coni_quantidade:Number(i.Coni_quantidade),Coni_valorunitario:Number(i.Coni_valorunitario)})}
 persist(next);
}
async function deleteRecord(table,id){if(!writable())return;const key=tables[table], row=data[table].find(x=>String(x[key])===String(id));if(!row)return;
 if(table==='Clientes'&&data.Condicional.some(x=>String(x.Cli_codigo)===String(id))){toast('Não é possível excluir uma cliente vinculada a condicionais.',true);return}
 if(table==='Produtos'&&data.CondicionalItens.some(x=>String(x.Pro_codigo)===String(id))){toast('Este produto está vinculado a uma condicional e não pode ser excluído.',true);return}
 $('confirm-text').textContent='O registro #'+id+' será excluído permanentemente. '+(table==='Condicional'?'Os seus itens também serão removidos. ':'')+'Deseja continuar?';const d=$('confirm-dialog');d.returnValue='cancel';d.showModal();await new Promise(resolve=>d.addEventListener('close',resolve,{once:true}));if(d.returnValue!=='delete')return;
 if(working)return;working=true;try{
 if(mode==='cloud'){const rows=await rest(table,'DELETE',key+'=eq.'+encodeURIComponent(id));if(!Array.isArray(rows)||rows.length!==1)throw Error('O banco não confirmou a exclusão. Confira as permissões RLS.');data[table]=data[table].filter(x=>String(x[key])!==String(id));if(table==='Condicional')data.CondicionalItens=data.CondicionalItens.filter(x=>String(x.Cond_codigo)!==String(id))}
 else{const next=structuredClone(readLocal());if(table==='Clientes'&&next.Condicional.some(x=>String(x.Cli_codigo)===String(id)))throw Error('Esta cliente possui condicionais vinculadas.');if(table==='Produtos'&&next.CondicionalItens.some(x=>String(x.Pro_codigo)===String(id)))throw Error('Produto vinculado a uma condicional.');next[table]=next[table].filter(x=>String(x[key])!==String(id));if(table==='Condicional')next.CondicionalItens=next.CondicionalItens.filter(x=>String(x.Cond_codigo)!==String(id));persist(next)}
 render();toast('Registro excluído.');
 }catch(err){toast(err.message,true)}finally{working=false}
}
function validateConfig(url,key){let parsed;try{parsed=new URL(url)}catch{throw Error('Informe uma URL válida do Supabase.')}
 if(parsed.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/i.test(parsed.hostname)||parsed.username||parsed.password||parsed.port||parsed.search||parsed.hash||!['','/'].includes(parsed.pathname))throw Error('Use a URL HTTPS original do projeto Supabase (.supabase.co).');
 if(key.startsWith('sb_secret_'))throw Error('Chaves secretas não são permitidas.');
 if(!key.startsWith('sb_publishable_')){try{const part=key.split('.')[1];const decoded=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));if(decoded.role!=='anon')throw Error()}catch{throw Error('Utilize somente uma chave publishable ou anon pública.')}}return {url:parsed.origin,key};
}
async function request(path,method='GET',body,auth=true,extra={}){const headers={'apikey':config.key,'Content-Type':'application/json',...extra};if(auth){if(!session)throw Error('Entre novamente no Supabase.');headers.Authorization='Bearer '+session.access_token}
 let response;try{response=await fetch(config.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)})}catch{throw Error('Não foi possível acessar o Supabase. Confira a conexão.')}
 const raw=await response.text();let result;try{result=raw?JSON.parse(raw):null}catch{throw Error('Resposta inesperada do Supabase.')}
 if(!response.ok){const msg=response.status===401&&auth?'Sessão expirada ou acesso não autorizado. Reconecte em Configurações.':result?.code==='23503'?'Operação impedida: há registros vinculados ou um vínculo não é válido.':String(result?.message||result?.msg||result?.error_description||'Falha na solicitação ao Supabase.');const err=Error(msg);err.status=response.status;err.code=result?.code;if(auth&&response.status===401&&mode==='cloud')markOffline(msg);throw err}return result;
}
function persistAuth(next){session={access_token:next.access_token,refresh_token:next.refresh_token||session?.refresh_token,expiresAt:next.expiresAt||Date.now()+Number(next.expires_in||3600)*1000,url:config.url};try{localStorage.setItem(AUTH,JSON.stringify(session))}catch{toast('Não foi possível lembrar a sessão neste navegador.',true)}}
function readAuth(){try{const a=JSON.parse(localStorage.getItem(AUTH)||'null');return a?.url===config.url&&a.access_token&&a.refresh_token&&Number.isFinite(a.expiresAt)?a:null}catch{return null}}
function forgetAuth(){session=null;try{localStorage.removeItem(AUTH)}catch{}}
function markOffline(message){forgetAuth();mode='offline';data=emptyData();error=message||'Sessão encerrada. Entre novamente.';if($('editor').open)$('editor').close();setPage('configuracoes')}
async function refreshSession(){
 if(!session)throw Error('Entre novamente no Supabase.');
 if(Date.now()<session.expiresAt-60000)return;
 if(!refreshing){
  const refresh=async()=>{if(!session)throw Error('Entre novamente no Supabase.');const saved=readAuth();if(saved&&saved.expiresAt>session.expiresAt)session=saved;if(Date.now()<session.expiresAt-60000)return;
   try{const next=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh_token},false);if(!next?.access_token)throw Error('Não foi possível renovar a sessão.');persistAuth(next)}
   catch(err){if([400,401,403].includes(err.status))markOffline('Sessão expirada. Entre novamente.');throw err}
  };
  refreshing=(navigator.locks?.request?navigator.locks.request('stilo-chic-refresh-'+config.url,refresh):refresh()).finally(()=>{refreshing=null});
 }
 return refreshing;
}
async function rest(table,method='GET',query='',payload,headers={}){await refreshSession();return request('/rest/v1/'+table+(query?'?'+query:''),method,payload,true,{...(method==='GET'?{}:{Prefer:'return=representation'}),...headers})}
async function fetchTable(table){let all=[];const limit=500;for(let offset=0; ; offset+=limit){const rows=await rest(table,'GET','select=*&order='+tables[table]+'.asc&limit='+limit+'&offset='+offset);if(!Array.isArray(rows))throw Error('Resposta inválida para '+table);all.push(...rows);if(rows.length<limit)break;}return all}
async function reloadCloud(){
 const [Clientes,Condicional,Produtos]=await Promise.all(baseTables.map(fetchTable));
 let CondicionalItens=[];schemaReady=false;schemaError='';
 try{await rest('Condicional','GET','select=Cond_itens_vinculados&limit=1');CondicionalItens=await fetchTable('CondicionalItens');if(Condicional.some(c=>c.Cond_itens_vinculados&&!CondicionalItens.some(i=>String(i.Cond_codigo)===String(c.Cond_codigo))))throw Error('Há condicionais vinculadas sem itens visíveis. Confira as permissões.');schemaReady=true}
 catch(err){if(err.status===401)throw err;schemaError='Execute a migração 0.2.0 no SQL Editor do Supabase e clique em Atualizar dados. ('+err.message+')'}
 data={Clientes,Condicional,Produtos,CondicionalItens};error='';
}
async function connect(ev){ev.preventDefault();if(working||mode==='cloud'||mode==='connecting')return;const st=$('connection-status');working=true;$('cloud-connect').disabled=true;st.className='settings-status';st.textContent='Conectando…';try{
 const next=validateConfig($('project-url').value.trim(),$('project-key').value.trim());const email=$('login-email').value.trim(), password=$('login-password').value;
 if(!email||!password)throw Error('Informe o e-mail e a senha de um usuário cadastrado em Authentication.');
 config={...next,email};forgetAuth();const result=await request('/auth/v1/token?grant_type=password','POST',{email,password},false);
 if(!result?.access_token)throw Error('O Supabase não retornou uma sessão válida.');
 persistAuth(result);try{localStorage.setItem(CONFIG,JSON.stringify(config))}catch{toast('Não foi possível salvar a configuração neste navegador.',true)}
 $('login-password').value='';await reloadCloud();mode='cloud';render();toast('Conectado. Sessão lembrada neste navegador.');
 }catch(err){if(session){mode='offline';data=emptyData();error=err.message;render()}else{st.className='settings-status error';st.textContent=err.message}}
 finally{working=false;if($('cloud-connect'))$('cloud-connect').disabled=false}
}
async function restoreCloud(){if(working||!session)return;working=true;mode='connecting';render();try{await reloadCloud();mode='cloud';render();toast('Sessão restaurada.')}
 catch(err){if(err.status===401||err.status===403)forgetAuth();mode='offline';data=emptyData();error=err.message;setPage('configuracoes')}
 finally{working=false}
}
async function disconnect(){if(working)return;working=true;try{await request('/auth/v1/logout?scope=local','POST',undefined,true)}catch{}finally{forgetAuth();mode='offline';data=emptyData();error='';working=false;render();toast('Sessão encerrada. A configuração foi mantida.')}}

$('edit-form').addEventListener('submit',async ev=>{ev.preventDefault();if(!editing||working)return;working=true;$('save-editor').disabled=true;$('save-editor').textContent='Salvando…';$('form-error').hidden=true;try{const {table,id}=editing;const payload=getPayload(table,ev.currentTarget);await saveRecord(table,id,payload);$('editor').close();render();toast('Registro salvo com sucesso.')}catch(err){$('form-error').textContent=err.message;$('form-error').hidden=false}finally{working=false;$('save-editor').disabled=false;$('save-editor').textContent='Salvar'}});
$('close-editor').addEventListener('click',closeEditor);$('cancel-editor').addEventListener('click',closeEditor);$('editor').addEventListener('cancel',ev=>{if(working)ev.preventDefault()});
document.addEventListener('click',ev=>{const item=ev.target.closest('[data-page]');if(item){if(!working)setPage(item.dataset.page);return}const btn=ev.target.closest('[data-action]');if(!btn||working)return;const {action,table,id}=btn.dataset;if(!baseTables.includes(table))return;if(action==='new')openEditor(table);else if(action==='edit')openEditor(table,id);else if(action==='delete')deleteRecord(table,id)});
window.addEventListener('hashchange',()=>{const target=location.hash.slice(1);if(target!==page&&!working)setPage(target)});
window.addEventListener('storage',ev=>{if(mode==='local'&&ev.key===LOCAL&&!working){try{data=readLocal();error='';if(!$('editor').open)render()}catch(err){error=err.message;render()}}if(ev.key===AUTH&&mode!=='local'){const latest=readAuth();if(latest)session=latest;else if(mode==='cloud'&&!working)markOffline('A sessão foi encerrada em outra aba.')}});
try{
 const saved=JSON.parse(localStorage.getItem(CONFIG)||'null');
 if(saved?.url&&saved?.key){config={...validateConfig(saved.url,saved.key),email:saved.email||''};mode='offline';schemaReady=false;session=readAuth()}
 else data=readLocal();
}catch(err){error='Não foi possível carregar a configuração salva: '+err.message;mode='offline'}

setPage(mode==='offline'&&!session?'configuracoes':location.hash.slice(1)||'condicionais');if(session)restoreCloud();
// Recalcula na virada do dia mesmo com a página aberta, sem gravar no banco.
// O retorno à aba também atualiza após suspensão do dispositivo/navegador.
setInterval(refreshDateStatus,1000);
window.addEventListener('focus',refreshDateStatus);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDateStatus()});
