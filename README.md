# Stilo Chic by Flávia — versão 0.2.1

Aplicação web simples, para uma pessoa, com HTML, CSS, JavaScript e PostgreSQL/Supabase. Sem servidor próprio e sem credenciais particulares embutidas no código.

## Versão 0.2.1 — Prazos automáticos

A data local do computador ou celular é comparada à data prevista de retorno, sem conversão para UTC:

| Data atual | Status |
|---|---|
| Antes do retorno | Em andamento |
| No dia do retorno | Entregar hoje |
| Depois do retorno | Pendente |

Escolha **Automático pelo prazo** para acompanhar a condicional. **Finalizado** e **Cancelado** são situações manuais que prevalecem sobre o prazo até que o usuário reabra o registro explicitamente. Novos lançamentos exigem data de retorno. Registros antigos sem retorno aparecem como pendentes, para revisão, sem impedir o encerramento manual.

Os indicadores, a listagem, o filtro e a prévia no formulário usam a mesma regra. O aplicativo recalcula ao abrir, na virada do dia e ao voltar para a aba. A data/hora e o fuso do dispositivo precisam estar corretos.

Não é necessário executar outro SQL para atualizar da versão 0.2.0. Os estados automáticos são calculados na interface, sem atualizar em massa os registros. O campo `Cond_status` conserva os valores aceitos pela restrição já instalada; na gravação de uma condicional que vence hoje, o banco recebe `EM ANDAMENTO`, e a interface apresenta **Entregar hoje**. Uma consulta SQL direta desse campo não representa necessariamente o estado atual por prazo. Os encerramentos manuais ficam gravados normalmente.

## Atualizar o banco existente (apenas se ainda não tiver a migração 0.2.0)

1. Faça um backup do banco de dados.
2. No SQL Editor do Supabase, execute o arquivo `stilo_chic_v2_vinculo_produtos.sql` inteiro. Ele é uma migração transacional e preserva as três tabelas originais e os registros antigos. Cria somente `public."CondicionalItens"` e acrescenta `Cond_itens_vinculados` ao cabeçalho.
3. A migração detecta o único usuário em Authentication; se houver zero ou mais de um, a transação será revertida e será necessário informar explicitamente o UUID da conta autorizada na variável indicada no arquivo. As políticas RLS anteriores de Clientes, Produtos e Condicional são preservadas.
4. Na interface, conecte-se ou clique em Configurações → Atualizar dados. Sem a migração, os dados anteriores continuam consultáveis e as condicionais históricas continuam editáveis, mas não é possível criar novas condicionais na nuvem.

## Uso

- Cadastre clientes e produtos normalmente.
- Ao cadastrar uma condicional, selecione uma cliente e use **+ Produto**. Informe a quantidade e confira o preço unitário. Os totais são calculados automaticamente.
- O preço do produto é copiado para o item e pode ser ajustado para aquela negociação; alterar o cadastro do produto posteriormente não altera a condicional.
- Condicionais históricas mantêm os valores manuais até que sejam detalhadas com produtos. Depois que forem vinculadas, é obrigatório manter pelo menos um item.
- O sistema impede excluir um produto vinculado e mantém o vínculo entre a cliente, a condicional e as peças.
- O backend grava o cabeçalho e itens juntos pela função RPC `stilo_salvar_condicional`, com restrições de integridade e validação diferida dos totais.
- O backup JSON inclui itens, mas a importação automática ainda não existe.

## Conexão e sessão

Em Configurações, informe a URL do projeto Supabase, a chave pública **publishable** ou **anon** e entre com seu e-mail e senha de Supabase Authentication. A primeira conexão após atualizar a versão pode exigir novo login. A URL, chave pública, e-mail e tokens de sessão ficam salvos no armazenamento do navegador e a sessão é restaurada e renovada automaticamente. A senha nunca é persistida. Use em dispositivo confiável; sair da conta apaga os tokens e mantém a configuração. A limpeza dos dados do navegador ou a expiração/revogação da sessão exigirá novo login. A troca de navegador/origem também exige configuração separada.

Não coloque senhas ou chaves secret/service_role no repositório. A autenticação e as políticas RLS são a proteção real dos dados. O modo local é destinado apenas a testes e não sincroniza com o banco; quando há configuração salva, o sistema não volta silenciosamente ao modo local.

## Executar

Abra `index.html` e os arquivos adjacentes (`app.js` e `style.css`) pelo navegador ou mediante servidor HTTP estático. No repositório do Site estes arquivos ficam em `dist/`; no GitHub Pages ficam na raiz.

## Limites do escopo

Não é um ERP: não há estoque, venda, pagamentos, controle de devolução por item ou múltiplos usuários. A exclusão de uma condicional também exclui seus itens. Realize backups do Supabase independentemente da exportação JSON.

## Teste da lógica de prazos

Execute `node --test tests/status_dates.test.cjs` (Node.js 18+). O teste usa o código da interface, um relógio local controlado e simulações do DOM e da RPC; não usa registros reais do Supabase.
