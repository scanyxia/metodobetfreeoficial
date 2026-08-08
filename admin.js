/* =========================================================================
   BETFREE IA — admin.js
   -------------------------------------------------------------------------
   Painel administrativo. Só funciona para o usuário cujo profile tem
   role = 'admin' no banco — essa checagem é reforçada pelo próprio RLS
   do Supabase (um usuário comum, mesmo manipulando o JavaScript, só
   consegue ler/alterar a própria linha em "profiles"; a política
   "profiles_select_admin" / "profiles_update_admin" exige is_admin()).
========================================================================= */

(() => {
  'use strict';

  const ADMIN_ALIAS = 'metodobetfree';
  const ADMIN_ALIAS_EMAIL = 'metodobetfree@betfreeia.local';

  function sb() { return window.supabaseClient; }

  function resolveLoginIdentifier(raw) {
    const v = (raw || '').trim();
    if (v.toLowerCase() === ADMIN_ALIAS) return ADMIN_ALIAS_EMAIL;
    return v;
  }

  function show(id) {
    ['adminGate', 'adminLoginWrap', 'adminDenied', 'adminPanel'].forEach(x => {
      document.getElementById(x).style.display = (x === id) ? '' : 'none';
    });
  }

  let allProfiles = [];
  let currentFilter = 'todos';

  async function route() {
    if (!sb()) {
      show('adminLoginWrap');
      document.getElementById('adminLoginError').textContent = 'Supabase não configurado (edite supabase-config.js).';
      return;
    }
    const { data: { session } } = await sb().auth.getSession();
    if (!session || !session.user) {
      show('adminLoginWrap');
      return;
    }
    const { data: profile, error } = await sb()
      .from('profiles')
      .select('role')
      .eq('id', session.user.id)
      .maybeSingle();

    if (error || !profile || profile.role !== 'admin') {
      show('adminDenied');
      return;
    }
    show('adminPanel');
    await loadUsers();
  }

  document.getElementById('adminLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('adminLoginError');
    errEl.textContent = '';
    const email = resolveLoginIdentifier(document.getElementById('adminEmail').value);
    const password = document.getElementById('adminPassword').value;
    const { error } = await sb().auth.signInWithPassword({ email, password });
    if (error) {
      errEl.textContent = 'Login ou senha inválidos.';
      return;
    }
    show('adminGate');
    await route();
  });

  document.getElementById('adminLogout').addEventListener('click', async () => {
    await sb().auth.signOut();
    location.reload();
  });
  document.getElementById('adminDeniedLogout').addEventListener('click', async () => {
    await sb().auth.signOut();
    location.reload();
  });

  async function loadUsers() {
    const { data, error } = await sb()
      .from('profiles')
      .select('id, name, email, status, role, created_at, last_seen_at')
      .order('created_at', { ascending: false });
    if (error) {
      console.error(error);
      return;
    }
    allProfiles = data || [];
    renderStats();
    renderTable();
  }

  function renderStats() {
    document.getElementById('statTotal').textContent = allProfiles.length;
    document.getElementById('statPending').textContent = allProfiles.filter(p => p.status === 'pendente').length;
    document.getElementById('statActive').textContent = allProfiles.filter(p => p.status === 'ativo').length;
    document.getElementById('statBlocked').textContent = allProfiles.filter(p => p.status === 'bloqueado').length;
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function statusLabel(s) {
    return { pendente: 'Pendente', ativo: 'Ativo', bloqueado: 'Bloqueado' }[s] || s;
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function renderTable() {
    const search = document.getElementById('adminSearch').value.trim().toLowerCase();
    const rows = allProfiles.filter(p => {
      if (currentFilter !== 'todos' && p.status !== currentFilter) return false;
      if (search && !(`${p.name} ${p.email}`.toLowerCase().includes(search))) return false;
      if (p.role === 'admin') return false; // não lista o próprio admin na tabela de gestão
      return true;
    });

    const body = document.getElementById('adminTableBody');
    document.getElementById('adminEmptyMsg').style.display = rows.length ? 'none' : '';

    body.innerHTML = rows.map(p => `
      <tr data-id="${p.id}">
        <td class="admin-cell-name">${escapeHtml(p.name) || '—'}</td>
        <td>${escapeHtml(p.email)}</td>
        <td>${fmtDate(p.created_at)}</td>
        <td>${fmtDate(p.last_seen_at)}</td>
        <td><span class="admin-badge admin-badge-${p.status}">${statusLabel(p.status)}</span></td>
        <td class="admin-actions">
          ${p.status !== 'ativo' ? `<button class="admin-btn admin-btn-approve" data-action="ativo" data-id="${p.id}">Aprovar</button>` : ''}
          ${p.status !== 'bloqueado' ? `<button class="admin-btn admin-btn-block" data-action="bloqueado" data-id="${p.id}">Bloquear</button>` : ''}
          ${p.status === 'bloqueado' ? `<button class="admin-btn admin-btn-approve" data-action="ativo" data-id="${p.id}">Reativar</button>` : ''}
          <button class="admin-btn admin-btn-ghost" data-action="detail" data-id="${p.id}">Sessões</button>
          <button class="admin-btn admin-btn-danger" data-action="excluir" data-id="${p.id}">Excluir</button>
        </td>
      </tr>
    `).join('');

    body.querySelectorAll('button[data-action]').forEach(btn => {
      btn.addEventListener('click', () => handleAction(btn.dataset.action, btn.dataset.id));
    });
  }

  async function handleAction(action, id) {
    if (action === 'detail') { openDetail(id); return; }

    if (action === 'excluir') {
      if (!confirm('Excluir este usuário? Isso remove o cadastro dele do BET FREE IA (o login continua existindo no Supabase Auth — veja o SETUP-BETFREE-IA.md sobre exclusão completa).')) return;
      const { error } = await sb().from('profiles').delete().eq('id', id);
      if (error) { alert('Não foi possível excluir: ' + error.message); return; }
      await loadUsers();
      return;
    }

    // action é 'ativo' ou 'bloqueado'
    const { error } = await sb().from('profiles').update({ status: action }).eq('id', id);
    if (error) { alert('Não foi possível atualizar o status: ' + error.message); return; }
    await loadUsers();
  }

  async function openDetail(id) {
    const p = allProfiles.find(x => x.id === id);
    if (!p) return;
    document.getElementById('adminDetailName').textContent = p.name || '(sem nome)';
    document.getElementById('adminDetailEmail').textContent = p.email;
    document.getElementById('adminDetail').style.display = '';

    const list = document.getElementById('adminDetailSessions');
    list.innerHTML = '<p class="admin-sub">Carregando…</p>';
    const { data, error } = await sb()
      .from('session_log')
      .select('created_at, user_agent, approx_platform')
      .eq('user_id', id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error || !data || !data.length) {
      list.innerHTML = '<p class="admin-sub">Nenhum acesso registrado ainda.</p>';
      return;
    }
    list.innerHTML = data.map(s => `
      <div class="admin-session-item">
        <span>${fmtDate(s.created_at)}</span>
        <span class="admin-session-ua">${escapeHtml(s.approx_platform || '')} · ${escapeHtml((s.user_agent || '').slice(0, 90))}</span>
      </div>
    `).join('');
  }

  document.getElementById('adminDetailClose').addEventListener('click', () => {
    document.getElementById('adminDetail').style.display = 'none';
  });

  document.getElementById('adminSearch').addEventListener('input', renderTable);
  document.getElementById('adminRefresh').addEventListener('click', loadUsers);
  document.querySelectorAll('#adminFilterTabs .admin-filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#adminFilterTabs .admin-filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentFilter = tab.dataset.filter;
      renderTable();
    });
  });

  document.addEventListener('DOMContentLoaded', route);
})();
