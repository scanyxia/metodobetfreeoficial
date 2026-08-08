# BET FREE IA — Guia de configuração (login, Supabase, admin e deploy)

## 1. O que mudou no projeto

**Arquivos alterados:**
- `index.html` — foram adicionadas as telas de Login, Criar conta, Aguardando aprovação, Bloqueado, Esqueci senha e Redefinir senha (antes de qualquer outra tela). O `script.js` deixou de ser carregado de forma fixa no final da página — agora ele só é carregado depois que o login é confirmado. Também foram adicionados: botão "Sair da conta", o modal de "Identificar gatilho" e as novas seções "Seus principais gatilhos" e "Histórico de resistência" na tela de Progresso, além de novos botões no fluxo do botão vermelho de emergência.
- `style.css` — foram só **adicionados** estilos novos no final do arquivo (telas de autenticação, painel administrativo, gatilhos, histórico de resistência). Nada do CSS existente foi removido ou alterado.
- `script.js` — a forma de salvar/carregar dados passou a ser por usuário (antes era uma única chave fixa no localStorage; agora cada usuário tem a sua) e passou a sincronizar com o Supabase. Foi adicionada a lógica de registro de gatilhos e histórico de resistência. Todo o restante (dashboard, exercícios, chat, bloqueador, gráficos, badges, plano personalizado etc.) continua exatamente como estava.

**Arquivos novos:**
- `supabase-config.js` — onde você cola a URL e a chave pública do seu projeto Supabase.
- `auth.js` — toda a lógica de login, cadastro, recuperação de senha e liberação do app.
- `admin.html` + `admin.js` — o Painel Administrativo (página separada).
- `supabase-schema.sql` — script para criar as tabelas e as regras de segurança no Supabase.
- Este arquivo (`SETUP-BETFREE-IA.md`).

Nada do projeto original foi apagado — a interface, cores, layout, textos e funcionalidades do BET FREE IA continuam as mesmas. O que existe agora é uma "porta de entrada" com login real antes de chegar até elas.

---

## 2. Como funciona agora (visão geral)

- O app deixou de guardar tudo **só** no localStorage. Agora existe uma conta de verdade (Supabase Auth), um banco de dados (Postgres, dentro do Supabase) e permissões reais (Row Level Security) — não é um login "de mentira" feito só em JavaScript.
- Todo cadastro novo nasce com status **PENDENTE** e só é liberado quando você aprova no Painel Administrativo.
- Cada usuário só enxerga e só edita os próprios dados — isso é garantido pelo banco (RLS), não apenas escondido na tela.
- O progresso do usuário (check-ins, exercícios, gatilhos etc.) continua guardado localmente (rápido, funciona offline) **e** é sincronizado com a nuvem, para não se perder ao trocar de aparelho.

---

## 3. Passo a passo: configurar o Supabase

### 3.1 Criar o projeto
1. Crie uma conta em [supabase.com](https://supabase.com) e crie um novo projeto (escolha uma senha forte para o banco — guarde-a, é diferente da senha do admin do app).
2. Aguarde o projeto terminar de ser provisionado (leva alguns minutos).

### 3.2 Criar as tabelas e as regras de segurança
1. No painel do Supabase, vá em **SQL Editor → New query**.
2. Abra o arquivo `supabase-schema.sql` (que veio junto com este projeto), copie todo o conteúdo e cole no editor.
3. Clique em **Run**. Isso cria as tabelas `profiles`, `user_state`, `session_log`, as funções auxiliares e todas as políticas de RLS.

### 3.3 Pegar a URL e a chave pública (anon key)
1. No painel do Supabase, vá em **Project Settings → API**.
2. Copie o valor de **Project URL**.
3. Copie o valor de **anon public** (a chave pública — NÃO copie a `service_role`).
4. Abra o arquivo `supabase-config.js` e substitua:
   ```js
   const SUPABASE_URL = 'COLE_AQUI_A_URL_DO_SEU_PROJETO_SUPABASE';
   const SUPABASE_ANON_KEY = 'COLE_AQUI_A_ANON_PUBLIC_KEY_DO_SEU_PROJETO_SUPABASE';
   ```
   pelos valores reais.

### 3.4 (Recomendado) Ajustar a confirmação de e-mail
Por padrão, o Supabase exige que o usuário confirme o e-mail antes de conseguir fazer login. Como o app já tem uma aprovação manual (status pendente/ativo), você pode:
- **Manter a confirmação de e-mail ativada** (mais seguro — evita cadastros com e-mails inválidos), ou
- **Desativá-la** em **Authentication → Providers → Email → "Confirm email"**, se preferir que a única barreira seja a sua aprovação manual.

Isso é uma escolha sua — o app funciona dos dois jeitos.

---

## 4. Como configurar o administrador

O login do administrador é `metodobetfree`, mas o Supabase Auth trabalha com e-mail e senha — por isso o app internamente usa o e-mail técnico `metodobetfree@betfreeia.local` para essa conta (isso é só um identificador técnico, ninguém digita esse e-mail, só o usuário `metodobetfree`).

1. No painel do Supabase, vá em **Authentication → Users → Add user → Create new user**.
2. E-mail: `metodobetfree@betfreeia.local`
3. Senha: `28572050` (ou troque por outra senha forte de sua escolha — só ajuste depois no login do painel administrativo).
4. Marque a opção para já criar o usuário como confirmado (**Auto Confirm User**), se disponível.
5. Depois de criado, vá em **Table Editor → profiles**, encontre a linha desse usuário (procure pelo e-mail) e mude a coluna `role` de `user` para `admin`. Você pode deixar o `status` como `ativo`.

Pronto — a senha do administrador nunca fica no código, ela existe apenas dentro do Supabase.

---

## 5. Como aprovar um usuário

1. Acesse `admin.html` (ex.: `https://seusite.com/admin.html`) e entre com `metodobetfree` e a senha configurada.
2. Na lista de usuários, encontre quem está com status **Pendente**.
3. Clique em **Aprovar**. O status muda para **Ativo** e a pessoa já consegue entrar no BET FREE IA na próxima vez que fizer login (ou ao clicar em "Já fui aprovado, verificar novamente" na tela de espera).

## 6. Como bloquear (ou reativar) um usuário

1. No Painel Administrativo, encontre o usuário na lista.
2. Clique em **Bloquear**. O status muda para **Bloqueado** — a próxima tentativa de login mostra a mensagem de acesso bloqueado.
3. Para desfazer, clique em **Reativar** (mesmo botão de aprovar, reaparece quando o status é Bloqueado).

**Sobre o botão Excluir:** ele remove o cadastro (`profiles`) do usuário — a pessoa deixa de aparecer no app e de conseguir usá-lo. Por limitação de segurança do Supabase, apagar **completamente** o login (a linha em `auth.users`) só pode ser feito com a `service_role key` (chave secreta), que nunca deve ficar no navegador. Duas formas de fazer isso quando for necessário:
- Apagar manualmente em **Authentication → Users** no painel do Supabase; ou
- Criar uma Supabase Edge Function usando a `service_role key` (fica guardada só no servidor do Supabase, nunca no site) para automatizar isso — posso te ajudar a montar essa função se você quiser essa automação no futuro.

---

## 7. Colocando tudo no GitHub

Se o projeto ainda não é um repositório Git:
```bash
cd pasta-do-projeto
git init
git add .
git commit -m "Adiciona login real com Supabase, painel admin e proteção de conta"
```

Se o repositório já existe no GitHub:
```bash
git add .
git commit -m "Adiciona login real com Supabase, painel admin e proteção de conta"
git push
```

**Importante:** `supabase-config.js` contém apenas a URL e a chave pública (anon key) — ela é feita para ser pública, então não tem problema ela ir para o GitHub, mesmo em um repositório público. O que nunca deve ir para o GitHub (nem para lugar nenhum no frontend) é a `service_role key` do Supabase — essa nunca aparece em nenhum arquivo deste projeto.

Depois do push, publique como sempre faz (GitHub Pages, Vercel, Netlify etc.) — nenhum passo de build é necessário, é HTML/CSS/JS puro.

---

## 8. O que você ainda precisa configurar antes de colocar em produção

- [ ] Preencher `supabase-config.js` com a URL e a anon key do seu projeto.
- [ ] Rodar o `supabase-schema.sql` no SQL Editor do Supabase.
- [ ] Criar o usuário administrador (`metodobetfree@betfreeia.local`) em Authentication → Users e definir `role = admin` na tabela `profiles`.
- [ ] Decidir se quer manter ou desativar a confirmação de e-mail (item 3.4).
- [ ] Testar o fluxo completo em produção: criar uma conta de teste → ver ela aparecer como "Pendente" no painel → aprovar → conseguir logar → bloquear → confirmar que o acesso é negado.
- [ ] (Opcional) Configurar o e-mail de "Redefinir senha" em **Authentication → Email Templates**, e o domínio de envio de e-mails do Supabase, para que os e-mails de recuperação de senha cheguem com boa entregabilidade.
- [ ] (Opcional) Se quiser excluir contas por completo (não só o cadastro), montar a Edge Function com a service_role key, como explicado no item 6.

---

## 9. Coisas que foram mantidas exatamente como avisado (sem invenções)

- O **Bloqueador Inteligente** continua sendo uma lista organizada pelo próprio usuário + um guia de configuração manual no aparelho — o app não bloqueia nada sozinho no sistema operacional, porque isso não é tecnicamente possível a partir de HTML/CSS/JS de um site. Isso já estava assim no projeto original e não foi alterado.
- A "proteção contra compartilhamento" implementada é: registro de último acesso e de dispositivo/navegador por login (tabela `session_log`, visível para o admin em **Painel Administrativo → Sessões**) e a possibilidade de bloquear a conta a qualquer momento. Não existe um bloqueio automático por "múltiplos dispositivos", porque isso derrubaria pessoas trocando de celular ou de rede legitimamente — como você pediu.
- Migração de dados antigos: se alguém já usava o BET FREE IA no navegador **antes** dessa atualização (dados salvos localmente sem login), esses dados não são automaticamente vinculados a uma conta nova, porque antes não existia o conceito de usuário. A partir de agora, tudo que for feito dentro de uma conta logada passa a ser salvo e sincronizado normalmente.
