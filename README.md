# Stilo Chic by Flávia

Aplicação web provisória para controle de condicionais, versão 0.1.1. Interface em português, feita em HTML, CSS e JavaScript sem dependências externas. Não há dados de clientes, credenciais nem chaves no repositório.

## Executar

- Abra `index.html` no navegador, ou sirva a pasta em um servidor HTTP local (`python -m http.server 8000` e acesse `http://localhost:8000`).
- Para hospedagem, publique os arquivos do repositório no GitHub Pages (Settings → Pages → Deploy from a branch → main → /(root)). Também pode ser servido em qualquer hospedagem estática que mantenha os arquivos na mesma pasta.
- O modo local usa armazenamento do navegador. Não é compartilhado entre dispositivos; utilize dados fictícios para testar. O backup JSON é uma exportação de consulta; ainda não há importação automática.

## Abas

- **Condicionais:** cadastro, edição, exclusão com confirmação, busca e filtro de status. Cliente obrigatório, código automático, data, observação, peças, saída, retorno, responsável, entrega, valor total e status.
- **Clientes:** código automático, nome, telefone/WhatsApp, busca, edição e exclusão. A exclusão é impedida se houver uma condicional vinculada.
- **Produtos:** código, descrição, valor unitário, busca, edição e exclusão.
- **Configurações:** conexão autenticada ao Supabase e exportação JSON.

## Banco PostgreSQL/Supabase

A interface chama a API Data REST do Supabase com os identificadores exatos do script original:

| Tabela | Campos |
| --- | --- |
| public."Clientes" | Cli_codigo, Cli_nome, Cli_numero |
| public."Produtos" | Pro_codigo, Pro_descricao, Pro_valor |
| public."Condicional" | Cond_codigo, Cli_codigo, Cond_data, Cond_observacao, Cond_unpecas, Cond_saida, Cond_retorno, Cond_responsavel, Cond_entrega, Cond_valortotal, Cond_status |

O navegador não se conecta diretamente ao SQL Server nem ao PostgreSQL por senha de banco. A estrutura original não inclui uma tabela de itens da condicional: quantidade e valor total são preenchidos manualmente, e o cadastro de produtos é independente. Os status sugeridos nesta versão são PENDENTE, EM ANDAMENTO, FINALIZADO e CANCELADO; outros status já existentes no banco também serão apresentados. Não há sincronização entre dados locais e o Supabase.

### Ativar acesso ao banco real

1. Confirme que as três tabelas do script PostgreSQL original existem no esquema public com as maiúsculas/minúsculas preservadas.
2. No painel Supabase, crie os usuários autorizados na área Authentication. Não abra cadastro público.
3. Revise as políticas de Row Level Security (RLS) e os privilégios das tabelas. O script original habilitou RLS sem políticas. O arquivo `supabase_acesso_exemplo.sql` é um **exemplo opcional**: substitua o UUID ilustrativo pelo UUID real do usuário autorizado e revise as políticas existentes antes de executar no SQL Editor. Ele não recria nem apaga tabelas. As políticas permitem a esse usuário gerenciar os três cadastros compartilhados.
4. Em Configurações do aplicativo, informe a URL original do projeto (`https://...supabase.co`) e uma chave **publishable** ou **anon**. Entre com o e-mail e senha do usuário do Authentication. Nunca cole a chave service_role, secret ou senha do banco. Não adicione chaves ou clientes ao código-fonte.
5. Valide a segurança testando as operações com uma conta autorizada e uma não autorizada, de preferência em um projeto de homologação, antes de cadastrar informações reais.

A URL e a chave pública podem ser guardadas no armazenamento local do navegador após uma conexão bem-sucedida. A senha não é salva; os tokens existem apenas na memória e a sessão é encerrada ao recarregar a página. O modo local e a nuvem mantêm cadastros independentes. A leitura vazia não comprova que o RLS está configurado corretamente.

Referências oficiais: [Segurança dos dados](https://supabase.com/docs/guides/database/secure-data), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) e [Autenticação por senha](https://supabase.com/docs/guides/auth/passwords).

## Limitações da versão provisória

- Rascunho em modo local, não recomendado para dados pessoais reais.
- Conexão remota depende de credenciais e políticas do seu projeto; nenhum acesso ao banco foi realizado ou validado sem esses dados.
- Não há tabela de itens por condicional, autenticação no modo local, importação de backup, multiempresa, relatório ou instalador nesta versão.
