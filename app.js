'use strict';
const $=id=>document.getElementById(id);
const tables={Clientes:'Cli_codigo',Condicional:'Cond_codigo',Produtos:'Pro_codigo'};
const emptyData=()=>({Clientes:[],Condicional:[],Produtos:[]});
const LOCAL='stilo-chic:v1:data',CONFIG='stilo-chic:v1:config';
const statuses=['PENDENTE','EM ANDAMENTO','FINALIZADO','CANCELADO'];
const statusNames={'PENDENTE':'Pendente','EM ANDAMENTO':'Em andamento','FINALIZADO':'Finalizado','CANCELADO':'Cancelado'};
const labels={clientes:'Clientes',condicionais:'Condicionais',configuracoes:'Configurações'};
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=escapeHTML;
const normal=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const money=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v)||0);
const displayDate=v=>v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split('-').reverse().join('/'):'—';
const today=()=>{const n=new Date();return [n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-')};
let data=emptyData(), config={url:'',key:''}, session=null, refreshing=null, mode='local', page='condicionais', editing=null, working=false, error='', toastTimer;
const filters={condicionais:{q:'',status:''},clientes:{q:''},produtos:{q:''}};
function readLocal(){const raw=localStorage.getItem(LOCAL);if(!raw)return emptyData();const p=JSON.parse(raw);for(const table of Object.keys(tables)){if(!Array.isArray(p[table]))throw Error('Arquivo local inválido.');}return p}
function persist(next){localStorage.setItem(LOCAL,JSON.stringify(next));data=next}
function toast(msg,bad=false){const el=$('toast');el.textContent=msg;el.className='toast'+(bad?' bad':'');el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4200)}
function updateMode(){ $('mode-label').textContent=mode==='cloud'?'Supabase conectado':'Modo local';$('mode-dot').classList.toggle('connected',mode==='cloud'); }
function setPage(next){if(!labels[next])next='condicionais';page=next;location.hash=next;document.querySelectorAll('[data-page]').forEach(el=>{if(el.dataset.page===next)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')});document.title='Stilo Chic · '+labels[next];render()}
function client(id){return data.Clientes.find(x=>String(x.Cli_codigo)===String(id))}
function tableStatus(v){return '<span class="status '+e(normal(v).replace(/[^a-z]+/g,'-'))+'">'+e(statusNames[v]||v||'—')+'</span>'}
function actions(table,id){return '<div class="actions"><button class="link-btn" data-action="edit" data-table="'+table+'" data-id="'+e(id)+'">Editar</button><button class="link-btn delete" data-action="delete" data-table="'+table+'" data-id="'+e(id)+'">Excluir</button></div>'}
function emptyRow(n,col,desc,table,icon){return '<tr><td class="empty" colspan="'+col+'"><div class="empty-mark" aria-hidden="true">'+icon+'</div><strong>'+e(n)+'</strong><p>'+e(desc)+'</p>'+(table?'<button class="btn secondary" data-action="new" data-table="'+table+'">Cadastrar agora</button>':'')+'</td></tr>'}
function pageHeader(title,desc,cta='',table=''){return '<div class="page-head"><div><h1>'+title+'</h1><p>'+desc+'</p></div>'+(cta?'<button class="btn primary" data-action="new" data-table="'+table+'">+ '+cta+'</button>':'')+'</div>'}
function searchBox(id,ph){return '<div class="search"><input id="'+id+'" type="search" aria-label="'+e(ph)+'" placeholder="'+e(ph)+'"></div>'}
function rowsCount(n){return n+' '+(n===1?'registro':'registros')}
function warning(){return error?'<div class="error screen-error" role="alert">'+e(error)+'</div>':''}
function render(){updateMode();const el=$('content');
 if(page==='condicionais'){
  const abertas=data.Condicional.filter(x=>['PENDENTE','EM ANDAMENTO'].includes(x.Cond_status));
  const total=abertas.reduce((v,x)=>v+Number(x.Cond_valortotal||0),0);
  const opts=[...new Set([...statuses,...data.Condicional.map(x=>x.Cond_status).filter(Boolean)])];
  el.innerHTML=pageHeader('Condicionais','Acompanhe as peças enviadas e seus retornos.','Nova condicional','Condicional')+warning()+
  '<div class="stats"><div class="stat"><span>Total de condicionais</span><strong>'+data.Condicional.length+'</strong></div><div class="stat"><span>Em aberto</span><strong>'+abertas.length+'</strong></div><div class="stat"><span>Valor em aberto</span><strong>'+money(total)+'</strong></div></div>'+
  '<section class="panel"><div class="toolbar">'+searchBox('cond-search','Buscar por cliente, código ou responsável')+'<select id="status-filter" aria-label="Filtrar por status"><option value="">Todos os status</option>'+opts.map(s=>'<option value="'+e(s)+'">'+e(statusNames[s]||s)+'</option>').join('')+'</select></div><div class="table-wrap"><table><thead><tr><th>Código / Cliente</th><th>Data</th><th>Saída</th><th>Retorno</th><th class="right">Peças</th><th class="right">Valor total</th><th>Status</th><th class="right">Ações</th></tr></thead><tbody id="cond-rows"></tbody></table></div><div class="table-footer" id="cond-count"></div></section>';
  $('cond-search').value=filters.condicionais.q;$('status-filter').value=filters.condicionais.status;renderCondRows();
  $('cond-search').addEventListener('input',ev=>{filters.condicionais.q=ev.target.value;renderCondRows()});
  $('status-filter').addEventListener('change',ev=>{filters.condicionais.status=ev.target.value;renderCondRows()});
 }else if(page==='clientes'){
  el.innerHTML=pageHeader('Clientes','Cadastre e consulte as clientes da loja.','Nova cliente','Clientes')+warning()+'<section class="panel"><div class="toolbar">'+searchBox('cli-search','Buscar por nome, código ou telefone')+'</div><div class="table-wrap"><table><thead><tr><th>Código</th><th>Nome</th><th>Telefone / WhatsApp</th><th class="right">Ações</th></tr></thead><tbody id="cli-rows"></tbody></table></div><div class="table-footer" id="cli-count"></div></section>';
  $('cli-search').value=filters.clientes.q;renderCliRows();$('cli-search').addEventListener('input',ev=>{filters.clientes.q=ev.target.value;renderCliRows()});
 }else renderSettings();
}
function renderCondRows(){if(!$('cond-rows'))return;
 const f=filters.condicionais;const result=data.Condicional.filter(x=>(!f.status||x.Cond_status===f.status)&&normal([x.Cond_codigo,client(x.Cli_codigo)?.Cli_nome,x.Cond_responsavel,x.Cond_entrega].join(' ')).includes(normal(f.q))).sort((a,b)=>String(b.Cond_data).localeCompare(String(a.Cond_data))||Number(b.Cond_codigo)-Number(a.Cond_codigo));
 $('cond-rows').innerHTML=result.length?result.map(x=>'<tr><td><span class="cell-main">'+e(client(x.Cli_codigo)?.Cli_nome||'Cliente #'+x.Cli_codigo)+'</span><span class="cell-sub">#'+e(x.Cond_codigo)+'</span></td><td>'+displayDate(x.Cond_data)+'</td><td>'+displayDate(x.Cond_saida)+'</td><td>'+displayDate(x.Cond_retorno)+'</td><td class="right">'+e(x.Cond_unpecas)+'</td><td class="right cell-main">'+money(x.Cond_valortotal)+'</td><td>'+tableStatus(x.Cond_status)+'</td><td>'+actions('Condicional',x.Cond_codigo)+'</td></tr>').join(''):emptyRow(f.q||f.status?'Nenhum resultado':'Nenhuma condicional cadastrada',8,f.q||f.status?'Tente alterar a busca ou os filtros.':'Cadastre uma condicional para começar a controlar as saídas.',f.q||f.status?null:'Condicional','▤');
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
 const el=$('content');el.innerHTML=pageHeader('Configurações','Gerencie os produtos e a conexão com o banco de dados.')+warning()+
 '<div class="settings-grid"><section class="panel"><div class="panel-title"><div><h2>Banco de dados</h2><p>Armazenamento e acesso aos cadastros.</p></div><span class="status '+(mode==='cloud'?'finalizado':'pendente')+'">'+(mode==='cloud'?'Supabase':'Local')+'</span></div><div class="settings-body">'+
 '<p class="notice '+(mode==='cloud'?'success-note':'')+'">'+(mode==='cloud'?'Sessão autenticada. Os cadastros estão sendo consultados no Supabase. As permissões são definidas pelas políticas RLS do banco.':'Você está no modo local. Os cadastros ficam neste navegador, não no banco SQL. Use apenas para testes nesta versão.')+'</p>'+
 '<form id="connection-form"><div class="form-grid"><label class="wide">URL do projeto Supabase<input id="project-url" type="url" placeholder="https://seu-projeto.supabase.co" value="'+e(config.url)+'" '+(mode==='cloud'?'readonly':'')+'></label><label class="wide">Chave pública (publishable ou anon)<input id="project-key" type="password" autocomplete="off" placeholder="Chave pública do projeto" value="'+e(config.key)+'" '+(mode==='cloud'?'readonly':'')+'><span class="hint">Nunca utilize a chave secreta, service_role ou a senha do banco.</span></label></div>'+
 (mode==='cloud'?'<div class="settings-actions"><button class="btn secondary" id="cloud-refresh" type="button">Atualizar dados</button><button class="btn secondary" id="cloud-disconnect" type="button">Sair e usar modo local</button></div>':'<div class="credentials"><h3>Entrar no Supabase</h3><div class="form-grid"><label>E-mail<input id="login-email" type="email" autocomplete="username" placeholder="Seu e-mail"></label><label>Senha<input id="login-password" type="password" autocomplete="current-password" placeholder="Senha de acesso"></label></div><div class="settings-actions"><button class="btn primary" type="submit" id="cloud-connect">Conectar</button></div></div>')+
 '<div class="settings-status" id="connection-status" role="status"></div></form></div></section>'+
 '<section class="panel product-panel"><div class="panel-title"><div><h2>Produtos</h2><p>Cadastro de descrição e valor unitário.</p></div><button class="btn primary" data-action="new" data-table="Produtos">+ Novo produto</button></div><div class="toolbar">'+searchBox('prod-search','Buscar por código ou descrição')+'</div><div class="table-wrap"><table><thead><tr><th>Código</th><th>Descrição</th><th class="right">Valor</th><th class="right">Ações</th></tr></thead><tbody id="prod-rows"></tbody></table></div><div class="table-footer" id="prod-count"></div></section>'+
 '<section class="panel"><div class="panel-title"><div><h2>Backup</h2><p>Exportar os registros atualmente carregados em JSON.</p></div><button class="btn secondary" id="export-data" type="button">Exportar backup</button></div></section></div>';
 $('prod-search').value=filters.produtos.q;renderProdRows();$('prod-search').addEventListener('input',ev=>{filters.produtos.q=ev.target.value;renderProdRows()});
 $('connection-form').addEventListener('submit',connect);
 $('cloud-disconnect')?.addEventListener('click',disconnect);
 $('cloud-refresh')?.addEventListener('click',async()=>{try{await reloadCloud();render();toast('Dados atualizados.')}catch(err){toast(err.message,true)}});
 $('export-data').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),...data},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='stilo-chic-backup-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast('Backup exportado.')});
}
function field(label,key,type='text',value='',attrs='',wide=false){return '<label class="'+(wide?'wide':'')+'"><span>'+label+'</span><input name="'+key+'" type="'+type+'" value="'+e(value)+'" '+attrs+'></label>'}
const required=' <span class="required">*</span>';
function openEditor(table,id){if(working)return;
 const row=id==null?null:data[table].find(x=>String(x[tables[table]])===String(id));if(id!=null&&!row){toast('Registro não encontrado.',true);return}
 if(table==='Condicional'&&!data.Clientes.length){toast('Cadastre uma cliente antes de criar a condicional.',true);setPage('clientes');openEditor('Clientes');return}
 editing={table,id:row?.[tables[table]]??null};const x=row||{};let body='';const names={Clientes:'cliente',Condicional:'condicional',Produtos:'produto'};
 $('dialog-title').textContent=(row?'Editar ':'Cadastrar ')+names[table];$('dialog-subtitle').textContent=row?'Código '+editing.id:'O código será gerado automaticamente.';
 if(table==='Clientes')body=field('Nome'+required,'Cli_nome','text',x.Cli_nome,'required maxlength="150" autocomplete="name"',true)+field('Telefone / WhatsApp','Cli_numero','tel',x.Cli_numero,'maxlength="30" autocomplete="tel"',true);
 if(table==='Produtos')body=field('Descrição'+required,'Pro_descricao','text',x.Pro_descricao,'required maxlength="200"',true)+field('Valor unitário (R$)'+required,'Pro_valor','number',x.Pro_valor??'0','required min="0" max="9999999999.99" step="0.01"',true);
 if(table==='Condicional'){
 const customerOpts=data.Clientes.slice().sort((a,b)=>String(a.Cli_nome).localeCompare(String(b.Cli_nome),'pt-BR')).map(c=>'<option value="'+e(c.Cli_codigo)+'" '+(String(c.Cli_codigo)===String(x.Cli_codigo)?'selected':'')+'>'+e(c.Cli_nome)+' (#'+e(c.Cli_codigo)+')</option>').join('');
 const state=x.Cond_status||'PENDENTE';const opts=[...new Set([...statuses,state])];
 body='<label class="wide"><span>Cliente'+required+'</span><select name="Cli_codigo" required><option value="">Selecione uma cliente</option>'+customerOpts+'</select></label>'+
 field('Data'+required,'Cond_data','date',x.Cond_data||today(),'required')+
 '<label><span>Status'+required+'</span><select name="Cond_status" required>'+opts.map(s=>'<option value="'+e(s)+'" '+(state===s?'selected':'')+'>'+e(statusNames[s]||s)+'</option>').join('')+'</select></label>'+
 field('Data de saída','Cond_saida','date',x.Cond_saida)+field('Data de retorno','Cond_retorno','date',x.Cond_retorno)+
 field('Quantidade de peças'+required,'Cond_unpecas','number',x.Cond_unpecas??'0','required min="0" max="2147483647" step="1"')+
 field('Valor total (R$)'+required,'Cond_valortotal','number',x.Cond_valortotal??'0','required min="0" max="9999999999.99" step="0.01"')+
 field('Responsável','Cond_responsavel','text',x.Cond_responsavel,'maxlength="150"')+field('Entrega','Cond_entrega','text',x.Cond_entrega,'maxlength="150"')+
 '<label class="wide">Observação<textarea name="Cond_observacao" placeholder="Informações adicionais">'+e(x.Cond_observacao)+'</textarea></label>';
 }
 $('dialog-fields').innerHTML='<div class="form-grid">'+body+'</div>';$('form-error').hidden=true;$('editor').showModal();
}
function closeEditor(){if(!working)$('editor').close()}
function getPayload(table,form){const f=new FormData(form), val=k=>String(f.get(k)??'').trim(), opt=k=>val(k)||null;
 if(table==='Clientes'){if(!val('Cli_nome'))throw Error('Informe o nome da cliente.');return {Cli_nome:val('Cli_nome'),Cli_numero:opt('Cli_numero')}}
 if(table==='Produtos'){if(!val('Pro_descricao'))throw Error('Informe a descrição do produto.');return {Pro_descricao:val('Pro_descricao'),Pro_valor:Number(val('Pro_valor'))}}
 const cli=client(val('Cli_codigo'));if(!cli)throw Error('Selecione uma cliente válida.');
 const out={Cli_codigo:cli.Cli_codigo,Cond_data:val('Cond_data'),Cond_observacao:opt('Cond_observacao'),Cond_unpecas:Number(val('Cond_unpecas')),Cond_saida:opt('Cond_saida'),Cond_retorno:opt('Cond_retorno'),Cond_responsavel:opt('Cond_responsavel'),Cond_entrega:opt('Cond_entrega'),Cond_valortotal:Number(val('Cond_valortotal')),Cond_status:val('Cond_status')};
 if(out.Cond_saida&&out.Cond_retorno&&out.Cond_retorno<out.Cond_saida)throw Error('A data de retorno não pode ser anterior à saída.');
 return out;
}
async function saveRecord(table,id,payload){const key=tables[table];
 if(mode==='cloud'){const rows=await rest(table,id==null?'POST':'PATCH',id==null?'':key+'=eq.'+encodeURIComponent(id),payload);if(!Array.isArray(rows)||rows.length!==1)throw Error('O banco não confirmou a gravação. Confira as permissões RLS.');const item=rows[0];data[table]=data[table].filter(x=>String(x[key])!==String(item[key])).concat(item);return}
 const next=structuredClone(readLocal());if(table==='Condicional'&&!next.Clientes.some(x=>String(x.Cli_codigo)===String(payload.Cli_codigo)))throw Error('A cliente não existe mais.');
 let row;if(id==null){const raw=next._sequence||{};const n=Math.max(Number(raw[table]||0),...next[table].map(x=>Number(x[key])),0)+1;next._sequence={...raw,[table]:n};row={...payload,[key]:n};next[table].push(row)}
 else{const ix=next[table].findIndex(x=>String(x[key])===String(id));if(ix<0)throw Error('Registro não encontrado. Atualize a página.');row={...payload,[key]:id};next[table][ix]=row}
 persist(next);
}
async function deleteRecord(table,id){const key=tables[table], row=data[table].find(x=>String(x[key])===String(id));if(!row)return;
 if(table==='Clientes'&&data.Condicional.some(x=>String(x.Cli_codigo)===String(id))){toast('Não é possível excluir uma cliente vinculada a condicionais.',true);return}
 $('confirm-text').textContent='O registro #'+id+' será excluído permanentemente. Deseja continuar?';const d=$('confirm-dialog');d.returnValue='cancel';d.showModal();await new Promise(resolve=>d.addEventListener('close',resolve,{once:true}));if(d.returnValue!=='delete')return;
 if(working)return;working=true;try{
 if(mode==='cloud'){const rows=await rest(table,'DELETE',key+'=eq.'+encodeURIComponent(id));if(!Array.isArray(rows)||rows.length!==1)throw Error('O banco não confirmou a exclusão. Confira as permissões RLS.');data[table]=data[table].filter(x=>String(x[key])!==String(id))}
 else{const next=structuredClone(readLocal());if(table==='Clientes'&&next.Condicional.some(x=>String(x.Cli_codigo)===String(id)))throw Error('Esta cliente possui condicionais vinculadas.');next[table]=next[table].filter(x=>String(x[key])!==String(id));persist(next)}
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
 if(!response.ok){if(response.status===401&&auth)throw Error('Sessão expirada ou acesso não autorizado. Reconecte em Configurações.');if(result?.code==='23503')throw Error('Não é possível excluir: há registros vinculados.');throw Error(String(result?.message||result?.msg||result?.error_description||'Falha na solicitação ao Supabase.'))}return result;
}
async function refreshSession(){if(!session)throw Error('Entre novamente no Supabase.');if(Date.now()<session.expiresAt-60000)return;if(!refreshing)refreshing=(async()=>{const next=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh_token},false);session={...next,expiresAt:Date.now()+Number(next.expires_in||3600)*1000}})().finally(()=>{refreshing=null});return refreshing}
async function rest(table,method='GET',query='',payload,headers={}){await refreshSession();return request('/rest/v1/'+table+(query?'?'+query:''),method,payload,true,{...(method==='GET'?{}:{Prefer:'return=representation'}),...headers})}
async function fetchTable(table){let all=[];const limit=500;for(let offset=0; ; offset+=limit){const rows=await rest(table,'GET','select=*&order='+tables[table]+'.asc&limit='+limit+'&offset='+offset);if(!Array.isArray(rows))throw Error('Resposta inválida para '+table);all.push(...rows);if(rows.length<limit)break;}return all}
async function reloadCloud(){const [Clientes,Condicional,Produtos]=await Promise.all(Object.keys(tables).map(fetchTable));data={Clientes,Condicional,Produtos};error=''}
async function connect(ev){ev.preventDefault();if(working||mode==='cloud')return;const st=$('connection-status');working=true;$('cloud-connect').disabled=true;st.className='settings-status';st.textContent='Conectando...';try{
 const next=validateConfig($('project-url').value.trim(),$('project-key').value.trim());const email=$('login-email').value.trim(), password=$('login-password').value;
 if(!email||!password)throw Error('Informe o e-mail e a senha de um usuário cadastrado em Authentication.');
 config=next;const result=await request('/auth/v1/token?grant_type=password','POST',{email,password},false);
 if(!result?.access_token)throw Error('O Supabase não retornou uma sessão válida.');session={...result,expiresAt:Date.now()+Number(result.expires_in||3600)*1000};
 await reloadCloud();mode='cloud';try{localStorage.setItem(CONFIG,JSON.stringify(config))}catch{}$('login-password').value='';render();toast('Sessão autenticada no Supabase.');
 }catch(err){session=null;mode='local';st.className='settings-status error';st.textContent=err.message;try{data=readLocal()}catch{} }
 finally{working=false;if($('cloud-connect'))$('cloud-connect').disabled=false}
}
async function disconnect(){if(working)return;working=true;try{await request('/auth/v1/logout?scope=local','POST',undefined,true)}catch{}finally{session=null;mode='local';try{data=readLocal();error=''}catch(err){data=emptyData();error=err.message}working=false;render();toast('Modo local ativado.')}}
$('edit-form').addEventListener('submit',async ev=>{ev.preventDefault();if(!editing||working)return;working=true;$('save-editor').disabled=true;$('save-editor').textContent='Salvando…';$('form-error').hidden=true;try{const {table,id}=editing;const payload=getPayload(table,ev.currentTarget);await saveRecord(table,id,payload);$('editor').close();render();toast('Registro salvo com sucesso.')}catch(err){$('form-error').textContent=err.message;$('form-error').hidden=false}finally{working=false;$('save-editor').disabled=false;$('save-editor').textContent='Salvar'}});
$('close-editor').addEventListener('click',closeEditor);$('cancel-editor').addEventListener('click',closeEditor);$('editor').addEventListener('cancel',ev=>{if(working)ev.preventDefault()});
document.addEventListener('click',ev=>{const item=ev.target.closest('[data-page]');if(item){if(!working)setPage(item.dataset.page);return}const btn=ev.target.closest('[data-action]');if(!btn||working)return;const {action,table,id}=btn.dataset;if(!tables[table])return;if(action==='new')openEditor(table);else if(action==='edit')openEditor(table,id);else if(action==='delete')deleteRecord(table,id)});
window.addEventListener('hashchange',()=>{const target=location.hash.slice(1);if(target!==page&&!working)setPage(target)});
window.addEventListener('storage',ev=>{if(mode==='local'&&ev.key===LOCAL&&!working){try{data=readLocal();error='';if(!$('editor').open)render()}catch(err){error=err.message;render()}}});
try{data=readLocal();const saved=JSON.parse(localStorage.getItem(CONFIG)||'null');if(saved?.url&&saved?.key)config=saved}catch(err){error='Não foi possível carregar o armazenamento local: '+err.message}
$('top-date').textContent=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'long',year:'numeric'}).format(new Date());
setPage(location.hash.slice(1)||'condicionais');
