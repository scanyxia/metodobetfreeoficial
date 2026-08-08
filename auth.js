/* =========================================================================
   BETFREE IA — auth.js
   -------------------------------------------------------------------------
   Responsável por TUDO relacionado a login real com Supabase:
   - Login / Criar conta / Esqueci minha senha / Redefinir senha
   - Verificação de status (pendente / ativo / bloqueado)
   - Carregar o app (app-shell) somente depois do login aprovado
   - Sincronizar o estado do usuário (progresso, check-ins etc.) com a
     tabela `user_state` do Supabase, além de manter o localStorage local
     como cache rápido/offline
   - Registrar sessão (último acesso, dispositivo/navegador) para ajudar
     a identificar compartilhamento de conta

   Este arquivo é carregado ANTES do script.js. O script.js só é
   injetado dinamicamente depois que o login é confirmado e aprovado —
   por isso o app "de dentro" (dashboard, exercícios, chat etc.) nunca
   fica acessível sem autenticação real.
========================================================================= */

(() => {
  'use strict';

  const ADMIN_ALIAS = 'metodobetfree';
  const ADMIN_ALIAS_EMAIL = 'metodobetfree@betfreeia.local';

  // Sinaliza para o script.js que ele NÃO deve se auto-inicializar sozinho.
  window.__BF_MANAGED_INIT__ = true;

  function sb() {
    return window.supabaseClient;
  }

  function ensureConfigured() {
    if (!sb()) {
      showScreen('screen-login');
      setFormMessage('loginError', 'O sistema de login ainda não foi configurado (faltam a URL e a chave do Supabase em supabase-config.js). Fale com o administrador do projeto.', true);
      document.querySelectorAll('#loginForm button[type="submit"], #signupForm button[type="submit"]').forEach(b => b.disabled = true);
      return false;
    }
    return true;
  }

  /* ---------------------------------------------------------------------
     Navegação simples entre telas (independente do script.js, que ainda
     não foi carregado nesse momento).
  --------------------------------------------------------------------- */
  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
  }

  function setFormMessage(elId, text, isError) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('form-msg-error', !!isError);
    el.classList.toggle('form-msg-ok', !isError && !!text);
  }

  function resolveLoginIdentifier(raw) {
    const v = (raw || '').trim();
    if (v.toLowerCase() === ADMIN_ALIAS) return ADMIN_ALIAS_EMAIL;
    return v;
  }

  /* ---------------------------------------------------------------------
     Estado local por usuário (namespacing do localStorage)
  --------------------------------------------------------------------- */
  function storageKeyFor(userId) {
    return 'BETFREE_STATE_' + userId;
  }

  async function pullRemoteStateIntoLocal(userId) {
    const key = storageKeyFor(userId);
    window.__BF_STORAGE_KEY__ = key;
    try {
      const { data, error } = await sb()
        .from('user_state')
        .select('data')
        .eq('user_id', userId)
        .maybeSingle();
      if (!error && data && data.data) {
        localStorage.setItem(key, JSON.stringify(data.data));
      }
      // Se não existir linha remota ainda, mantemos o que já estiver no
      // localStorage local (ou o app cria um estado novo do zero) — o
      // primeiro saveState() do app vai criar a linha na nuvem.
    } catch (e) {
      console.warn('[BETFREE IA] Não foi possível buscar o progresso salvo na nuvem. Usando dados locais.', e);
    }
  }

  let syncTimer = null;
  function syncState(state) {
    if (!sb() || !window.__BF_CURRENT_USER_ID__) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(async () => {
      try {
        await sb().from('user_state').upsert({
          user_id: window.__BF_CURRENT_USER_ID__,
          data: state,
          updated_at: new Date().toISOString()
        });
      } catch (e) {
        console.warn('[BETFREE IA] Falha ao sincronizar progresso com a nuvem (ficou salvo só localmente por enquanto).', e);
      }
    }, 1200);
  }

  async function resetRemoteState() {
    if (!sb() || !window.__BF_CURRENT_USER_ID__) return;
    try {
      await sb().from('user_state').delete().eq('user_id', window.__BF_CURRENT_USER_ID__);
    } catch (e) {
      console.warn('[BETFREE IA] Falha ao limpar progresso na nuvem.', e);
    }
  }

  async function signOut() {
    try { await sb().auth.signOut(); } catch (e) { /* noop */ }
    window.__BF_CURRENT_USER_ID__ = null;
    window.__BF_STORAGE_KEY__ = null;
    location.reload();
  }

  window.BFAuth = {
    syncState,
    resetState: resetRemoteState,
    signOut,
    getUserId: () => window.__BF_CURRENT_USER_ID__
  };

  /* ---------------------------------------------------------------------
     Carregar o app real (script.js) depois do login aprovado
  --------------------------------------------------------------------- */
  function loadAppScript() {
    return new Promise((resolve, reject) => {
      if (window.BFApp) { resolve(); return; }
      const s = document.createElement('script');
      s.src = 'script.js';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Falha ao carregar script.js'));
      document.body.appendChild(s);
    });
  }

  async function enterApprovedApp(user, profile) {
    window.__BF_CURRENT_USER_ID__ = user.id;
    await pullRemoteStateIntoLocal(user.id);

    // Melhor esforço: registra último acesso + um log de sessão/dispositivo
    // (ajuda o admin a perceber compartilhamento de conta — sem bloquear
    // ninguém automaticamente).
    try {
      await sb().from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', user.id);
      await sb().from('session_log').insert({
        user_id: user.id,
        user_agent: navigator.userAgent || null,
        approx_platform: (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || null
      });
    } catch (e) { /* não é crítico para o usuário conseguir entrar */ }

    try {
      await loadAppScript();
      window.BFApp.init();
    } catch (e) {
      console.error(e);
      showScreen('screen-login');
      setFormMessage('loginError', 'Login aprovado, mas houve um erro ao carregar o aplicativo. Recarregue a página.', true);
    }
  }

  /* ---------------------------------------------------------------------
     Decide o que mostrar assim que sabemos se há sessão e qual o status
  --------------------------------------------------------------------- */
  async function routeBySession() {
    if (!ensureConfigured()) return;

    const { data: { session } } = await sb().auth.getSession();
    if (!session || !session.user) {
      showScreen('screen-login');
      return;
    }

    const user = session.user;
    const { data: profile, error } = await sb()
      .from('profiles')
      .select('status, role, name')
      .eq('id', user.id)
      .maybeSingle();

   if (error || !profile) {
  showScreen('screen-login');
  setFormMessage('loginError', 'Não foi possível carregar seu cadastro. Tente novamente em instantes.', true);
  return;
}

if (profile.role === 'admin') {
  window.location.href = 'admin.html';
  return;
}

if (profile.status === 'bloqueado') {
  showScreen('screen-blocked');
  return;
}

if (profile.status === 'pendente') {
  showScreen('screen-pending');
  return;
}

// status === 'ativo'
showScreen('screen-authgate');
await enterApprovedApp(user, profile);
  }

  /* ---------------------------------------------------------------------
     Formulários
  --------------------------------------------------------------------- */
  function wireLoginForm() {
    const form = document.getElementById('loginForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ensureConfigured()) return;
      setFormMessage('loginError', '', false);
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      const email = resolveLoginIdentifier(document.getElementById('loginEmail').value);
      const password = document.getElementById('loginPassword').value;
      try {
        const { error } = await sb().auth.signInWithPassword({ email, password });
        if (error) {
          setFormMessage('loginError', 'E-mail ou senha inválidos.', true);
          btn.disabled = false;
          return;
        }
        await routeBySession();
      } catch (err) {
        setFormMessage('loginError', 'Não foi possível entrar agora. Tente novamente.', true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  function wireSignupForm() {
    const form = document.getElementById('signupForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ensureConfigured()) return;
      setFormMessage('signupError', '', false);
      const name = document.getElementById('signupName').value.trim();
      const email = document.getElementById('signupEmail').value.trim();
      const password = document.getElementById('signupPassword').value;
      const confirm = document.getElementById('signupPasswordConfirm').value;

      if (!name || !email || !password) {
        setFormMessage('signupError', 'Preencha todos os campos.', true);
        return;
      }
      if (password.length < 6) {
        setFormMessage('signupError', 'A senha precisa ter pelo menos 6 caracteres.', true);
        return;
      }
      if (password !== confirm) {
        setFormMessage('signupError', 'As senhas não conferem.', true);
        return;
      }

      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const { error } = await sb().auth.signUp({
          email,
          password,
          options: { data: { name } }
        });
        if (error) {
          setFormMessage('signupError', error.message === 'User already registered'
            ? 'Já existe uma conta com esse e-mail.'
            : 'Não foi possível criar a conta. Verifique os dados e tente novamente.', true);
          btn.disabled = false;
          return;
        }
        // Cadastro criado com status "pendente" (definido automaticamente
        // pelo banco). Encerramos a sessão (se houver) e mostramos o aviso.
        try { await sb().auth.signOut(); } catch (e) { /* noop */ }
        form.reset();
        showScreen('screen-pending');
      } catch (err) {
        setFormMessage('signupError', 'Não foi possível criar a conta agora. Tente novamente.', true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  function wireForgotForm() {
    const form = document.getElementById('forgotForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ensureConfigured()) return;
      setFormMessage('forgotMsg', '', false);
      const email = document.getElementById('forgotEmail').value.trim();
      if (!email) return;
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await sb().auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + window.location.pathname
        });
        setFormMessage('forgotMsg', 'Se esse e-mail estiver cadastrado, enviamos um link para redefinir a senha.', false);
      } catch (err) {
        setFormMessage('forgotMsg', 'Não foi possível enviar o e-mail agora. Tente novamente.', true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  function wireResetForm() {
    const form = document.getElementById('resetForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMessage('resetMsg', '', false);
      const p1 = document.getElementById('resetPassword').value;
      const p2 = document.getElementById('resetPasswordConfirm').value;
      if (p1.length < 6) {
        setFormMessage('resetMsg', 'A senha precisa ter pelo menos 6 caracteres.', true);
        return;
      }
      if (p1 !== p2) {
        setFormMessage('resetMsg', 'As senhas não conferem.', true);
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const { error } = await sb().auth.updateUser({ password: p1 });
        if (error) {
          setFormMessage('resetMsg', 'Não foi possível redefinir a senha. Solicite um novo link.', true);
          btn.disabled = false;
          return;
        }
        setFormMessage('resetMsg', 'Senha redefinida com sucesso! Você já pode entrar.', false);
        setTimeout(() => { showScreen('screen-login'); }, 1500);
      } catch (err) {
        setFormMessage('resetMsg', 'Não foi possível redefinir a senha agora.', true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  function wireNavLinks() {
    const map = [
      ['linkToSignup', 'screen-signup'],
      ['linkToLogin', 'screen-login'],
      ['linkToForgot', 'screen-forgot'],
      ['linkForgotToLogin', 'screen-login']
    ];
    map.forEach(([id, target]) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', (e) => { e.preventDefault(); showScreen(target); });
    });

    const pendingRefresh = document.getElementById('pendingRefresh');
    if (pendingRefresh) pendingRefresh.addEventListener('click', () => routeBySession());

    ['pendingLogout', 'blockedLogout'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', signOut);
    });

    // O botão "Sair da conta" fica dentro do app (tela Perfil), que só
    // existe no HTML estático — funciona mesmo antes do script.js carregar.
    const logoutProfile = document.getElementById('btnLogoutProfile');
    if (logoutProfile) logoutProfile.addEventListener('click', () => {
      if (confirm('Deseja sair da sua conta?')) signOut();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    wireLoginForm();
    wireSignupForm();
    wireForgotForm();
    wireResetForm();
    wireNavLinks();

    if (!sb()) {
      ensureConfigured();
      return;
    }

    sb().auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        showScreen('screen-reset');
      }
    });

    routeBySession();
  });
})();
