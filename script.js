/* =========================================================================
   BETFREE IA — script.js
   Aplicativo 100% client-side (HTML5 + CSS3 + JS ES6 + Chart.js + LocalStorage)
   Nenhum backend. Todo o estado vive em localStorage sob a chave BETFREE_STATE.

   Índice:
   1. Estado & persistência
   2. Utilitários de data
   3. Navegação entre telas
   4. Onboarding / avaliação inicial
   5. Dashboard
   6. Exercícios
   7. Chat IA (regras + respostas empáticas, sem apostas)
   8. Check-in diário
   9. Conquistas (badges)
   10. Relatórios (Chart.js)
   11. Plano personalizado (7/30/90 dias)
   12. Botão de emergência
   13. Perfil / Configurações
   14. Inicialização
   15. NOVO — Assistente BETFREE IA (especializado, com filtro de tema)
   16. NOVO — Bloqueador Inteligente de Sites e Apps
========================================================================= */

(() => {
'use strict';

/* =========================================================================
   1. ESTADO & PERSISTÊNCIA
========================================================================= */
// A chave de armazenamento agora é por usuário (definida pelo auth.js antes
// de este arquivo ser carregado), garantindo que os dados de uma pessoa
// nunca se misturem com os de outra no mesmo navegador/dispositivo.
const STORAGE_KEY = window.__BF_STORAGE_KEY__ || 'BETFREE_STATE';

const DEFAULT_STATE = () => ({
  onboarded: false,
  name: '',
  answers: {},
  riskLevel: null,           // 'baixo' | 'medio' | 'alto'
  goal: 'Completar 7 dias seguidos sem apostar',
  dailyLoss: 0,
  startDate: todayKey(),     // data em que começou a jornada
  lastBetDate: null,         // última vez que relatou ter apostado (null = nunca desde o início)
  createdAt: new Date().toISOString(),
  streakCheckins: 0,
  lastCheckinDate: null,
  checkins: [],              // {date, bet, mood, note}
  exercisesLog: {},          // { 'YYYY-MM-DD': [exerciseId, ...] }
  badges: [],
  chatHistory: [],
  darkMode: true,
  assistantChatHistory: [],  // NOVO: histórico do Assistente BETFREE IA especializado
  blockedSites: [],          // NOVO: lista do Bloqueador Inteligente
  triggersLog: [],           // NOVO: registro de gatilhos {date, time, trigger}
  resistanceLog: []          // NOVO: histórico de resistência {date, time, trigger, result, note}
});

let state = loadState();

function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return DEFAULT_STATE();
    return Object.assign(DEFAULT_STATE(), JSON.parse(raw));
  }catch(e){
    console.warn('Falha ao carregar estado, iniciando novo.', e);
    return DEFAULT_STATE();
  }
}

function saveState(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  // Sincroniza com o Supabase (banco na nuvem), quando disponível, para que
  // o progresso do usuário fique salvo de forma real e não apenas local.
  if(window.BFAuth && typeof window.BFAuth.syncState === 'function'){
    window.BFAuth.syncState(state);
  }
}

/* =========================================================================
   2. UTILITÁRIOS DE DATA
========================================================================= */
function todayKey(d = new Date()){
  return d.toISOString().slice(0,10); // YYYY-MM-DD
}
function daysBetween(dateKeyA, dateKeyB){
  const a = new Date(dateKeyA + 'T00:00:00');
  const b = new Date(dateKeyB + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}
function daysSinceStart(){
  const base = state.lastBetDate || state.startDate;
  return Math.max(0, daysBetween(base, todayKey()));
}
function fmtMoney(v){
  return 'R$' + Math.round(v).toLocaleString('pt-BR');
}
function weekdayShort(dateKey){
  const names = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  return names[new Date(dateKey + 'T00:00:00').getDay()];
}

/* =========================================================================
   3. NAVEGAÇÃO ENTRE TELAS
========================================================================= */
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if(el) el.classList.add('active');
}

function showAppScreen(targetId){
  document.querySelectorAll('.app-screen').forEach(s => s.classList.remove('active'));
  document.getElementById(targetId).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n => {
    n.classList.toggle('active', n.dataset.target === targetId);
  });
  if(targetId === 'screen-dashboard') renderDashboard();
  if(targetId === 'screen-exercises') renderExercises();
  if(targetId === 'screen-progress') renderProgress();
  if(targetId === 'screen-profile') renderProfile();
  if(targetId === 'screen-chat') renderChatIfEmpty();
}

function enterApp(){
  document.getElementById('app-shell').classList.add('active');
  showScreen('app-shell');
  showAppScreen('screen-dashboard');
  maybeOpenCheckin();
}

/* =========================================================================
   4. ONBOARDING / AVALIAÇÃO INICIAL
========================================================================= */
const ONB_STEPS = [
  { key: 'name', type: 'text', icon: '👋', title: 'Antes de começar, como podemos te chamar?', sub: 'Só usamos isso para deixar o app mais pessoal.', placeholder: 'Seu nome' },
  { key: 'tempo', type: 'choice', icon: '🕰️', title: 'Há quanto tempo você aposta?', options: ['Menos de 6 meses','Entre 6 meses e 2 anos','Entre 2 e 5 anos','Mais de 5 anos'] },
  { key: 'frequencia', type: 'choice', icon: '📅', title: 'Quantas vezes por semana você costuma apostar?', options: ['Raramente','1 a 2 vezes','3 a 5 vezes','Quase todos os dias'] },
  { key: 'perda', type: 'choice', icon: '💸', title: 'Em média, quanto você perde por mês com apostas?', options: ['Até R$100','Entre R$100 e R$500','Entre R$500 e R$2.000','Mais de R$2.000'] },
  { key: 'tipo', type: 'choice', icon: '🎲', title: 'Qual tipo de aposta você mais realiza?', options: ['Apostas esportivas (bets)','Cassino online (slots, roleta)','Jogo do bicho / rifas','Outras'] },
  { key: 'tentou', type: 'choice', icon: '🔁', title: 'Você já tentou parar antes?', options: ['Sim, várias vezes','Sim, uma vez','Nunca tentei','Estou tentando agora pela primeira vez'] },
  { key: 'motivo', type: 'text', icon: '❤️', title: 'Qual é o seu maior motivo para parar?', sub: 'Isso vai te ajudar a lembrar o porquê nos dias difíceis.', placeholder: 'Ex: minha família, minha saúde financeira...' },
  { key: 'gatilho', type: 'choice', icon: '⚡', title: 'Quando você sente mais vontade de apostar?', options: ['Quando estou sozinho(a)','Quando estou estressado(a)','Quando vejo propaganda de apostas','Quando estou entediado(a)','Depois de beber álcool'] },
  { key: 'sentimento', type: 'choice', icon: '💭', title: 'Como você se sente depois de perder dinheiro apostando?', options: ['Culpa e vergonha','Raiva e frustração','Ansiedade para recuperar o valor','Tristeza e desânimo'] },
  { key: 'loss_value', type: 'text', icon: '📊', title: 'Para calcular sua economia, qual valor médio você perde por dia? (opcional)', sub: 'Pode deixar em branco e ajustar depois nas configurações.', placeholder: 'Ex: 20', numeric: true }
];

let onbIndex = 0;
let onbAnswers = {};

function startOnboarding(){
  onbIndex = 0;
  onbAnswers = {};
  showScreen('screen-onboarding');
  renderOnbStep();
}

function renderOnbStep(){
  const step = ONB_STEPS[onbIndex];
  const body = document.getElementById('onbBody');
  document.getElementById('onbProgressFill').style.width = `${((onbIndex) / ONB_STEPS.length) * 100 + 8}%`;

  let html = `<span class="onb-step-icon">${step.icon}</span>
    <h2 class="onb-step-title">${step.title}</h2>`;
  if(step.sub) html += `<p class="onb-step-sub">${step.sub}</p>`;

  if(step.type === 'choice'){
    html += `<div class="onb-options">${step.options.map(o =>
      `<button class="onb-option" data-value="${o}">${o}</button>`).join('')}</div>`;
  } else {
    html += `<input class="onb-input" id="onbTextInput" type="${step.numeric ? 'number' : 'text'}"
      placeholder="${step.placeholder || ''}" value="${onbAnswers[step.key] || ''}">`;
  }
  html += `<button class="btn btn-primary btn-block" id="onbNext" ${step.type==='choice' ? 'disabled' : ''}>
    ${onbIndex === ONB_STEPS.length - 1 ? 'Concluir avaliação' : 'Continuar'}</button>`;

  body.innerHTML = html;

  if(step.type === 'choice'){
    body.querySelectorAll('.onb-option').forEach(btn => {
      btn.addEventListener('click', () => {
        body.querySelectorAll('.onb-option').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        onbAnswers[step.key] = btn.dataset.value;
        document.getElementById('onbNext').disabled = false;
      });
      if(onbAnswers[step.key] === btn.dataset.value) btn.classList.add('selected');
    });
    if(onbAnswers[step.key]) document.getElementById('onbNext').disabled = false;
  } else {
    const input = document.getElementById('onbTextInput');
    input.addEventListener('input', () => { onbAnswers[step.key] = input.value; });
    input.focus();
  }

  document.getElementById('onbNext').addEventListener('click', () => {
    const step2 = ONB_STEPS[onbIndex];
    if(step2.type === 'text'){
      const val = document.getElementById('onbTextInput').value.trim();
      if(step2.key === 'name' && !val){ return; }
      onbAnswers[step2.key] = val;
    }
    if(onbIndex < ONB_STEPS.length - 1){
      onbIndex++;
      renderOnbStep();
    } else {
      finishOnboarding();
    }
  });
}

document.getElementById('onbBack').addEventListener('click', () => {
  if(onbIndex > 0){ onbIndex--; renderOnbStep(); }
  else { showScreen('screen-landing'); }
});

function computeRisk(a){
  let score = 0;
  const map = {
    tempo: {'Menos de 6 meses':0,'Entre 6 meses e 2 anos':1,'Entre 2 e 5 anos':2,'Mais de 5 anos':3},
    frequencia: {'Raramente':0,'1 a 2 vezes':1,'3 a 5 vezes':2,'Quase todos os dias':3},
    perda: {'Até R$100':0,'Entre R$100 e R$500':1,'Entre R$500 e R$2.000':2,'Mais de R$2.000':3},
    tentou: {'Nunca tentei':0,'Estou tentando agora pela primeira vez':1,'Sim, uma vez':2,'Sim, várias vezes':3},
    sentimento: {'Tristeza e desânimo':1,'Culpa e vergonha':2,'Raiva e frustração':2,'Ansiedade para recuperar o valor':3}
  };
  Object.keys(map).forEach(k => { score += (map[k][a[k]] ?? 1); });
  if(score <= 5) return 'baixo';
  if(score <= 10) return 'medio';
  return 'alto';
}

function finishOnboarding(){
  state.name = onbAnswers.name || 'Amigo(a)';
  state.answers = onbAnswers;
  state.riskLevel = computeRisk(onbAnswers);
  state.dailyLoss = Number(onbAnswers.loss_value) || 0;
  state.startDate = todayKey();
  state.onboarded = true;
  saveState();
  enterApp();
}

/* =========================================================================
   5. DASHBOARD
========================================================================= */
const QUOTES = [
  'Cada dia sem apostar é uma vitória que ninguém pode tirar de você.',
  'Você não precisa ser perfeito. Só precisa continuar tentando.',
  'A vontade passa. A sua decisão de mudar, fica.',
  'Pequenos passos diários constroem grandes mudanças.',
  'Você é mais forte do que a vontade de apostar.',
  'Hoje é uma nova chance de escolher você mesmo.',
  'Recuperar-se não é uma linha reta — e tudo bem.',
  'Cada "não" para uma aposta é um "sim" para o seu futuro.'
];

function renderDashboard(){
  checkAndUnlockBadges();
  document.getElementById('dashGreeting').textContent = greetingByHour();
  document.getElementById('dashName').textContent = `${state.name} 👋`;
  document.getElementById('dashQuote').textContent = QUOTES[dayIndex() % QUOTES.length];

  const days = daysSinceStart();
  document.getElementById('statDays').textContent = days;
  document.getElementById('statMoney').textContent = fmtMoney(days * state.dailyLoss);
  document.getElementById('statStreak').textContent = `${state.streakCheckins}🔥`;
  document.getElementById('statLevel').textContent = Math.max(1, Math.floor(days / 7) + 1);

  document.getElementById('dashGoalCard').innerHTML = `
    <p style="font-weight:700;font-size:14.5px;margin-bottom:6px;">🎯 ${escapeHtml(state.goal)}</p>
    <p style="font-size:12.5px;color:var(--text-muted);">Nível de risco identificado: <strong style="color:var(--green-soft);">${riskLabel(state.riskLevel)}</strong></p>`;

  const mission = pickDailyExercises(1)[0];
  document.getElementById('dashMission').innerHTML = mission ? `
    <span class="exercise-icon">${mission.icon}</span>
    <div class="exercise-info">
      <h4>${mission.title}</h4>
      <p>${mission.minutes} min · ${mission.desc}</p>
    </div>` : '<p>Sem missão hoje.</p>';
  document.getElementById('dashMission').onclick = () => showAppScreen('screen-exercises');

  const didCheckin = state.lastCheckinDate === todayKey();
  document.getElementById('dashCheckinCard').innerHTML = didCheckin
    ? `<p style="font-size:13.5px;">✅ Você já fez seu check-in hoje. Volte amanhã!</p>`
    : `<p style="font-size:13.5px;margin-bottom:12px;">Você ainda não fez o check-in de hoje.</p>
       <button class="btn btn-primary btn-block" id="btnOpenCheckinDash">Fazer check-in agora</button>`;
  if(!didCheckin){
    document.getElementById('btnOpenCheckinDash').addEventListener('click', openCheckin);
  }

  const lastBadgeId = state.badges[state.badges.length - 1];
  const lastBadge = BADGES.find(b => b.id === lastBadgeId);
  document.getElementById('dashBadge').innerHTML = lastBadge
    ? `<span style="font-size:30px;">${lastBadge.icon}</span>
       <div><p style="font-weight:700;font-size:14px;">${lastBadge.label}</p>
       <p style="font-size:12px;color:var(--text-muted);">Conquista desbloqueada</p></div>`
    : `<p style="font-size:13px;color:var(--text-muted);">Continue firme para desbloquear sua primeira conquista 🏆</p>`;

  const recentCheckins = [...state.checkins].reverse().slice(0, 4);
  document.getElementById('dashActivity').innerHTML = recentCheckins.length
    ? recentCheckins.map(c => `
        <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--glass-border);font-size:12.5px;">
          <span>${weekdayShort(c.date)} · ${c.bet ? '🎲 apostou' : '✅ sem apostar'} · humor ${moodEmoji(c.mood)}</span>
          <span style="color:var(--text-faint);">${c.date.slice(8,10)}/${c.date.slice(5,7)}</span>
        </div>`).join('')
    : `<p style="font-size:12.5px;color:var(--text-muted);">Suas atividades vão aparecer aqui.</p>`;
}

function greetingByHour(){
  const h = new Date().getHours();
  if(h < 12) return 'Bom dia,';
  if(h < 18) return 'Boa tarde,';
  return 'Boa noite,';
}
function dayIndex(){ return Math.floor(new Date().getTime() / 86400000); }
function riskLabel(r){ return { baixo: 'Baixo', medio: 'Médio', alto: 'Alto' }[r] || '—'; }
function moodEmoji(m){
  return { ansioso:'😰', triste:'😢', feliz:'😊', motivado:'💪', estressado:'😣', esperancoso:'🌱' }[m] || '🙂';
}
function escapeHtml(s){
  const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML;
}

/* =========================================================================
   6. EXERCÍCIOS
========================================================================= */
const EXERCISES = [
  { id:'respiracao', icon:'🌬️', title:'Respiração guiada', desc:'Inspire e expire com calma para acalmar o corpo.', minutes:3 },
  { id:'atencao_plena', icon:'🧘', title:'Atenção plena', desc:'Observe 5 coisas ao seu redor, sem julgar.', minutes:5 },
  { id:'diario_emocional', icon:'📔', title:'Diário emocional', desc:'Escreva como você está se sentindo agora.', minutes:5 },
  { id:'registro_gatilhos', icon:'⚡', title:'Registro de gatilhos', desc:'Anote o que despertou vontade de apostar hoje.', minutes:4 },
  { id:'gratidao', icon:'🙏', title:'Exercício de gratidão', desc:'Liste 3 coisas boas que aconteceram hoje.', minutes:3 },
  { id:'reflexao', icon:'💭', title:'Reflexão diária', desc:'Pense sobre um momento em que você resistiu.', minutes:4 },
  { id:'planejamento', icon:'🗓️', title:'Planejamento do dia', desc:'Organize 3 tarefas simples para amanhã.', minutes:5 },
  { id:'motivos', icon:'❤️', title:'Lista de motivos para parar', desc:'Reforce por escrito por que você quer mudar.', minutes:4 },
  { id:'conquistas', icon:'🏆', title:'Lista de conquistas', desc:'Relembre tudo que você já superou até aqui.', minutes:3 },
  { id:'visualizacao', icon:'🔭', title:'Visualização dos objetivos', desc:'Imagine sua vida daqui a 6 meses sem apostas.', minutes:5 },
  { id:'dez_minutos', icon:'⏱️', title:'Técnica dos 10 minutos', desc:'Adie a vontade por 10 minutos e reavalie.', minutes:10 },
  { id:'caminhada', icon:'🚶', title:'Desafio de caminhar', desc:'Caminhe um pouco para colocar a cabeça no lugar.', minutes:10 },
  { id:'agua', icon:'💧', title:'Beber água', desc:'Beba um copo de água com atenção plena.', minutes:2 },
  { id:'musica', icon:'🎵', title:'Ouvir música', desc:'Escolha uma música que te acalma e ouça com atenção.', minutes:5 },
  { id:'leitura', icon:'📖', title:'Ler um livro', desc:'Leia algumas páginas para distrair a mente.', minutes:10 },
  { id:'ligar', icon:'📞', title:'Ligar para alguém de confiança', desc:'Converse com alguém que te apoia.', minutes:8 }
];

function pickDailyExercises(count = 5){
  const seed = dayIndex();
  const rotated = [...EXERCISES.slice(seed % EXERCISES.length), ...EXERCISES.slice(0, seed % EXERCISES.length)];
  return rotated.slice(0, count);
}

function todayExerciseLog(){
  return state.exercisesLog[todayKey()] || [];
}

function renderExercises(){
  const list = pickDailyExercises(5);
  const done = todayExerciseLog();
  const wrap = document.getElementById('exerciseList');
  wrap.innerHTML = list.map(ex => `
    <button class="exercise-card ${done.includes(ex.id) ? 'done' : ''}" data-id="${ex.id}">
      <span class="exercise-icon">${ex.icon}</span>
      <div class="exercise-info">
        <h4>${ex.title}</h4>
        <p>${ex.minutes} min · ${ex.desc}</p>
      </div>
      <span class="exercise-check">${done.includes(ex.id) ? '✓' : '›'}</span>
    </button>`).join('');

  wrap.querySelectorAll('.exercise-card').forEach(card => {
    card.addEventListener('click', () => openExerciseModal(card.dataset.id));
  });
}

let exTimer = null, exProgress = 0, exDurationMs = 0, exId = null;

function openExerciseModal(id){
  const ex = EXERCISES.find(e => e.id === id);
  exId = id;
  clearInterval(exTimer); exTimer = null; exProgress = 0;
  exDurationMs = ex.minutes * 60 * 1000;

  document.getElementById('exModalIcon').textContent = ex.icon;
  document.getElementById('exModalTitle').textContent = ex.title;
  document.getElementById('exModalTime').textContent = `${ex.minutes} min`;
  document.getElementById('exModalDesc').textContent = ex.desc;
  document.getElementById('exProgressFill').style.width = '0%';
  document.getElementById('exProgressLabel').textContent = '0%';

  const alreadyDone = todayExerciseLog().includes(id);
  const actionBtn = document.getElementById('btnExerciseAction');
  actionBtn.textContent = alreadyDone ? 'Concluído ✓' : 'Iniciar';
  actionBtn.disabled = alreadyDone;
  if(alreadyDone){
    document.getElementById('exProgressFill').style.width = '100%';
    document.getElementById('exProgressLabel').textContent = '100%';
  }

  document.getElementById('exerciseOverlay').classList.add('active');
}

document.getElementById('btnExerciseAction').addEventListener('click', () => {
  const btn = document.getElementById('btnExerciseAction');
  if(btn.textContent === 'Iniciar'){
    btn.textContent = 'Concluir agora';
    const startedAt = Date.now();
    exTimer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      exProgress = Math.min(100, (elapsed / exDurationMs) * 100);
      document.getElementById('exProgressFill').style.width = exProgress + '%';
      document.getElementById('exProgressLabel').textContent = Math.round(exProgress) + '%';
      if(exProgress >= 100) completeExercise();
    }, 200);
  } else if(btn.textContent === 'Concluir agora'){
    completeExercise();
  }
});

function completeExercise(){
  clearInterval(exTimer); exTimer = null;
  document.getElementById('exProgressFill').style.width = '100%';
  document.getElementById('exProgressLabel').textContent = '100%';
  const key = todayKey();
  if(!state.exercisesLog[key]) state.exercisesLog[key] = [];
  if(!state.exercisesLog[key].includes(exId)) state.exercisesLog[key].push(exId);
  saveState();
  const btn = document.getElementById('btnExerciseAction');
  btn.textContent = 'Concluído ✓';
  btn.disabled = true;
  document.getElementById('exModalDesc').textContent = 'Muito bem! Você concluiu esse exercício. Cada pequeno passo fortalece sua recuperação. 💪';
  renderExercises();
}

document.getElementById('btnExerciseClose').addEventListener('click', () => {
  clearInterval(exTimer); exTimer = null;
  document.getElementById('exerciseOverlay').classList.remove('active');
});

/* =========================================================================
   7. CHAT IA (baseado em regras — nunca incentiva apostas)
========================================================================= */
const QUICK_REPLIES = [
  'Estou com vontade de apostar',
  'Tive uma recaída',
  'Preciso de uma meta',
  'Me dê um exercício',
  'Só quero conversar'
];

function renderChatIfEmpty(){
  const box = document.getElementById('chatMessages');
  if(state.chatHistory.length === 0){
    addChatMessage('ai', `Oi, ${state.name}. Que bom te ver por aqui. Sou sua IA de apoio — pode falar comigo sobre qualquer coisa, sem medo de julgamento. Como você está se sentindo agora?`, false);
  } else {
    box.innerHTML = '';
    state.chatHistory.forEach(m => addChatMessage(m.role, m.text, false));
  }
  renderQuickReplies();
  scrollChatToBottom();
}

function renderQuickReplies(){
  const wrap = document.getElementById('chatQuickReplies');
  wrap.innerHTML = QUICK_REPLIES.map(q => `<button class="qr-btn" data-q="${escapeHtml(q)}">${q}</button>`).join('');
  wrap.querySelectorAll('.qr-btn').forEach(b => {
    b.addEventListener('click', () => sendUserMessage(b.dataset.q));
  });
}

function addChatMessage(role, text, persist = true){
  const box = document.getElementById('chatMessages');
  const div = document.createElement('div');
  div.className = `msg ${role === 'ai' ? 'msg-ai' : 'msg-user'}`;
  div.textContent = text;
  box.appendChild(div);
  if(persist){
    state.chatHistory.push({ role, text, time: Date.now() });
    if(state.chatHistory.length > 60) state.chatHistory = state.chatHistory.slice(-60);
    saveState();
  }
  scrollChatToBottom();
}

function scrollChatToBottom(){
  const box = document.getElementById('chatMessages');
  requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
}

function showTyping(){
  const box = document.getElementById('chatMessages');
  const div = document.createElement('div');
  div.className = 'msg-typing';
  div.id = 'typingIndicator';
  div.innerHTML = '<span></span><span></span><span></span>';
  box.appendChild(div);
  scrollChatToBottom();
}
function hideTyping(){
  const el = document.getElementById('typingIndicator');
  if(el) el.remove();
}

function sendUserMessage(text){
  if(!text.trim()) return;
  addChatMessage('user', text);
  document.getElementById('chatInput').value = '';
  showTyping();
  setTimeout(() => {
    hideTyping();
    const reply = getAIResponse(text);
    addChatMessage('ai', reply);
  }, 650 + Math.random() * 500);
}

document.getElementById('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('chatInput');
  sendUserMessage(input.value);
});

const EMPATHY_POOL = [
  'Entendo. Obrigado por compartilhar isso comigo — colocar em palavras já é um passo importante.',
  'Estou aqui com você. O que você está sentindo é válido.',
  'Isso não é fácil, e o fato de você estar tentando já diz muito sobre sua força.',
  'Respira fundo comigo por um instante. Você não está sozinho(a) nessa.',
  'Obrigado por confiar em mim para falar sobre isso.'
];

function getAIResponse(raw){
  const t = raw.toLowerCase();

  if(/apostei|apost[ae]i|recaí|recai|voltei a apostar/.test(t)){
    return `Obrigado por me contar, isso exige coragem. Uma recaída não apaga o progresso que você já fez — ela é parte do caminho para muita gente. Vamos juntos: o que você acha de fazer o exercício "Registro de gatilhos" agora, para entendermos o que aconteceu? E lembre-se: se a vontade voltar, use o botão vermelho de emergência a qualquer momento.`;
  }
  if(/vontade de apostar|quero apostar|não aguento|nao aguento|impulso/.test(t)){
    return `Essa vontade é intensa, mas ela passa — geralmente em poucos minutos. Toque no botão vermelho "Estou com vontade de apostar" na tela principal agora: ele vai te guiar por uma respiração de 5 minutos. Eu fico aqui com você.`;
  }
  if(/triste|desanimad|down|mal\b/.test(t)){
    return `Sinto muito que você esteja se sentindo assim. É normal ter dias mais difíceis nessa jornada. Que tal tentarmos o exercício de gratidão ou uma respiração guiada agora? Pequenas âncoras ajudam nos dias pesados.`;
  }
  if(/ansios|estressad|nervos/.test(t)){
    return `A ansiedade costuma vir junto com a vontade de apostar. Vamos desacelerar? Inspire por 4 segundos, segure por 4, solte por 6. Repita algumas vezes. Também temos um exercício de respiração guiada na aba Exercícios.`;
  }
  if(/feliz|motivad|bem\b|ótimo|otimo|animad/.test(t)){
    return `Que ótimo ouvir isso! Aproveite esse momento de energia positiva — talvez seja um bom dia para revisar sua lista de conquistas ou planejar o dia de amanhã. Continue assim! 🌱`;
  }
  if(/meta|objetivo/.test(t)){
    return `Vamos definir uma meta juntos. Pode ser algo como "ficar 7 dias sem apostar" ou "fazer 1 exercício por dia essa semana". Você pode registrar sua meta atual na aba Perfil > Configurações. Qual meta faz sentido pra você agora?`;
  }
  if(/exercício|exercicio|me dê algo|indicação|indicacao/.test(t)){
    const ex = pickDailyExercises(1)[0];
    return `Boa ideia. Que tal tentar "${ex.title}" agora? Leva cerca de ${ex.minutes} minutos. Você encontra na aba Exercícios. ${ex.desc}`;
  }
  if(/obrigad|valeu|grato/.test(t)){
    return `Eu que agradeço por confiar em mim. Estou sempre por aqui, 24 horas, sempre que você precisar. 💙`;
  }
  if(/sozinho|isolad|ninguém|ninguem/.test(t)){
    return `Você não está sozinho(a) nisso — mesmo que às vezes pareça. Além de mim, considere falar com alguém de confiança ou um profissional. Se quiser, posso te lembrar de ligar para alguém agora mesmo.`;
  }
  if(/dinheiro|dívida|divida|perdi/.test(t)){
    return `Lidar com perdas financeiras é muito pesado emocionalmente. Você não precisa resolver tudo hoje. Foque em não apostar mais hoje — isso já é o passo mais importante. Se fizer sentido, buscar orientação financeira profissional também pode ajudar bastante.`;
  }
  if(/oi|olá|ola|bom dia|boa tarde|boa noite/.test(t)){
    return `Oi, ${state.name}! Como posso te apoiar agora?`;
  }
  return EMPATHY_POOL[Math.floor(Math.random() * EMPATHY_POOL.length)] +
    ' Me conte mais sobre como você está, ou toque em um dos atalhos abaixo.';
}

/* =========================================================================
   8. CHECK-IN DIÁRIO
========================================================================= */
let checkinBet = null, checkinMood = null;

function maybeOpenCheckin(){
  if(state.lastCheckinDate !== todayKey()){
    setTimeout(openCheckin, 500);
  }
}

function openCheckin(){
  checkinBet = null; checkinMood = null;
  document.querySelectorAll('#checkinBetChoice .choice-btn').forEach(b => b.classList.remove('selected'));
  document.querySelectorAll('#checkinMoodChoice .mood-btn').forEach(b => b.classList.remove('selected'));
  document.getElementById('checkinNote').value = '';
  document.getElementById('btnSaveCheckin').disabled = true;
  document.getElementById('checkinOverlay').classList.add('active');
}

document.querySelectorAll('#checkinBetChoice .choice-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#checkinBetChoice .choice-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    checkinBet = btn.dataset.value === 'sim';
    updateCheckinSaveState();
  });
});
document.querySelectorAll('#checkinMoodChoice .mood-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#checkinMoodChoice .mood-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    checkinMood = btn.dataset.value;
    updateCheckinSaveState();
  });
});
function updateCheckinSaveState(){
  document.getElementById('btnSaveCheckin').disabled = !(checkinBet !== null && checkinMood);
}

document.getElementById('btnSaveCheckin').addEventListener('click', () => {
  const key = todayKey();
  const note = document.getElementById('checkinNote').value.trim();
  state.checkins.push({ date: key, bet: checkinBet, mood: checkinMood, note });

  if(checkinBet){
    state.lastBetDate = key;
  }

  if(state.lastCheckinDate){
    const gap = daysBetween(state.lastCheckinDate, key);
    state.streakCheckins = gap === 1 ? state.streakCheckins + 1 : 1;
  } else {
    state.streakCheckins = 1;
  }
  state.lastCheckinDate = key;

  saveState();
  checkAndUnlockBadges();
  document.getElementById('checkinOverlay').classList.remove('active');
  renderDashboard();

  if(checkinBet){
    setTimeout(() => {
      showAppScreen('screen-chat');
      addChatMessage('ai', 'Vi que você registrou uma aposta hoje. Obrigado por ser honesto(a) — isso é o que importa. Quer conversar sobre o que aconteceu?');
    }, 300);
  }
});

/* =========================================================================
   9. CONQUISTAS (BADGES)
========================================================================= */
const BADGES = [
  { id:'d1', days:1, icon:'🌱', label:'Primeiro dia' },
  { id:'d3', days:3, icon:'🔥', label:'3 dias' },
  { id:'d7', days:7, icon:'⭐', label:'7 dias' },
  { id:'d15', days:15, icon:'💎', label:'15 dias' },
  { id:'d30', days:30, icon:'🏅', label:'30 dias' },
  { id:'d60', days:60, icon:'🥈', label:'60 dias' },
  { id:'d90', days:90, icon:'🥇', label:'90 dias' },
  { id:'d180', days:180, icon:'👑', label:'180 dias' },
  { id:'d365', days:365, icon:'🏆', label:'365 dias' }
];

function checkAndUnlockBadges(){
  const days = daysSinceStart();
  let unlockedNew = null;
  BADGES.forEach(b => {
    if(days >= b.days && !state.badges.includes(b.id)){
      state.badges.push(b.id);
      unlockedNew = b;
    }
  });
  if(unlockedNew){
    saveState();
    showBadgeToast(unlockedNew);
  }
}

function showBadgeToast(badge){
  document.getElementById('badgeToastIcon').textContent = badge.icon;
  document.getElementById('badgeToastName').textContent = badge.label;
  const toast = document.getElementById('badgeToast');
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3200);
}

function renderBadgeGrid(){
  const grid = document.getElementById('badgeGrid');
  grid.innerHTML = BADGES.map(b => `
    <div class="badge-tile ${state.badges.includes(b.id) ? '' : 'locked'}">
      <span class="b-icon">${b.icon}</span>
      <span class="b-label">${b.label}</span>
    </div>`).join('');
}

/* =========================================================================
   10. RELATÓRIOS (Chart.js)
========================================================================= */
let chartStreak, chartMood, chartExercises, chartSavings;

function chartTheme(){
  return {
    grid: 'rgba(255,255,255,.06)',
    text: '#93A0B8',
    blue: '#4C8DFF',
    green: '#22D3A6'
  };
}

function lastNDays(n){
  const arr = [];
  const now = new Date();
  for(let i = n - 1; i >= 0; i--){
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    arr.push(todayKey(d));
  }
  return arr;
}

function renderProgress(){
  renderBadgeGrid();
  renderTriggerSummary();
  renderResistanceHistory();
  renderPlan(currentPlanDays);

  const theme = chartTheme();
  const days14 = lastNDays(14);

  // --- Dias consecutivos (streak diário: 1 se não apostou naquele dia) ---
  const checkinsByDate = {};
  state.checkins.forEach(c => { checkinsByDate[c.date] = c; });
  let running = 0;
  const streakData = days14.map(d => {
    const c = checkinsByDate[d];
    if(c){ running = c.bet ? 0 : running + 1; }
    return running;
  });

  chartStreak = renderLineChart(chartStreak, 'chartStreak', days14.map(d => d.slice(8,10)), streakData, theme.green, 'dias seguidos');

  // --- Humor da semana (últimos 7 check-ins) ---
  const moodOrder = ['ansioso','triste','estressado','esperancoso','feliz','motivado'];
  const moodLabels = ['Ansioso','Triste','Estressado','Esperançoso','Feliz','Motivado'];
  const last7Checkins = state.checkins.slice(-7);
  const moodCounts = moodOrder.map(m => last7Checkins.filter(c => c.mood === m).length);

  chartMood = renderBarChart(chartMood, 'chartMood', moodLabels, moodCounts, theme.blue, 'ocorrências');

  // --- Exercícios concluídos por dia (14 dias) ---
  const exData = days14.map(d => (state.exercisesLog[d] || []).length);
  chartExercises = renderBarChart(chartExercises, 'chartExercises', days14.map(d => d.slice(8,10)), exData, theme.green, 'exercícios');

  // --- Economia acumulada ---
  let acc = 0;
  const savingsData = days14.map(d => {
    const c = checkinsByDate[d];
    if(c && !c.bet) acc += state.dailyLoss;
    if(c && c.bet) acc = 0;
    return acc;
  });
  chartSavings = renderLineChart(chartSavings, 'chartSavings', days14.map(d => d.slice(8,10)), savingsData, theme.blue, 'R$ economizados');
}

function baseChartOptions(theme, label){
  return {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false }, tooltip: { callbacks: {} } },
    scales: {
      x: { ticks: { color: theme.text, font: { size: 10 } }, grid: { color: 'transparent' } },
      y: { ticks: { color: theme.text, font: { size: 10 } }, grid: { color: theme.grid }, beginAtZero: true }
    }
  };
}

function renderLineChart(instance, canvasId, labels, data, color, label){
  if(instance) instance.destroy();
  const theme = chartTheme();
  const ctx = document.getElementById(canvasId).getContext('2d');
  const gradient = ctx.createLinearGradient(0,0,0,180);
  gradient.addColorStop(0, color + '55');
  gradient.addColorStop(1, color + '00');
  return new Chart(ctx, {
    type: 'line',
    data: { labels, datasets: [{ data, borderColor: color, backgroundColor: gradient, fill: true, tension: .35, pointRadius: 2, pointBackgroundColor: color, borderWidth: 2, label }] },
    options: baseChartOptions(theme, label)
  });
}

function renderBarChart(instance, canvasId, labels, data, color, label){
  if(instance) instance.destroy();
  const theme = chartTheme();
  const ctx = document.getElementById(canvasId).getContext('2d');
  return new Chart(ctx, {
    type: 'bar',
    data: { labels, datasets: [{ data, backgroundColor: color + 'aa', borderRadius: 6, label, maxBarThickness: 22 }] },
    options: baseChartOptions(theme, label)
  });
}

/* =========================================================================
   11. PLANO PERSONALIZADO (7 / 30 / 90 DIAS)
========================================================================= */
const PLAN_TASKS_7 = [
  'Faça a avaliação inicial e conheça seu perfil de risco.',
  'Escreva sua lista de motivos para parar.',
  'Pratique respiração guiada por 3 minutos.',
  'Identifique 1 gatilho que aparece no seu dia a dia.',
  'Converse com a IA sobre como está se sentindo.',
  'Faça uma caminhada de 10 minutos.',
  'Celebre: você completou sua primeira semana!'
];

const PLAN_POOL_LONG = [
  'Registre seus gatilhos do dia.',
  'Pratique 5 minutos de atenção plena.',
  'Escreva no diário emocional.',
  'Liste 3 motivos de gratidão.',
  'Revise sua lista de conquistas.',
  'Converse com a IA sobre seu dia.',
  'Faça uma caminhada curta.',
  'Beba água com atenção plena.',
  'Ouça uma música que te acalma.',
  'Ligue para alguém de confiança.',
  'Visualize seus objetivos por 5 minutos.',
  'Use a técnica dos 10 minutos se sentir vontade.',
  'Planeje as tarefas de amanhã.',
  'Leia algumas páginas de um livro.'
];

function generateLongPlan(totalDays){
  const arr = [];
  for(let i = 1; i <= totalDays; i++){
    const task = PLAN_POOL_LONG[(i - 1) % PLAN_POOL_LONG.length];
    let extra = '';
    if(i % 7 === 0) extra = ' Revise sua semana e ajuste sua meta se precisar.';
    arr.push(`${task}${extra}`);
  }
  return arr;
}

let currentPlanDays = 7;

document.querySelectorAll('.plan-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.plan-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentPlanDays = Number(tab.dataset.plan);
    renderPlan(currentPlanDays);
  });
});

function renderPlan(days){
  const tasks = days === 7 ? PLAN_TASKS_7 : generateLongPlan(days);
  const container = document.getElementById('planContent');
  container.innerHTML = tasks.map((t, i) => `
    <div class="plan-day">
      <span class="plan-day-num">${i + 1}</span>
      <p>${t}</p>
    </div>`).join('');
}

/* =========================================================================
   12. BOTÃO DE EMERGÊNCIA
========================================================================= */
const EMERGENCY_PHRASES = [
  'Você já venceu essa vontade antes. Pode vencer de novo.',
  'Respire. Essa onda vai passar em poucos minutos.',
  'Você é mais do que esse impulso.',
  'Cada segundo que passa sem apostar já é uma vitória.',
  'Pense em quem está torcendo por você.'
];

let emergencyTimerInterval = null, emergencyPhraseInterval = null, emergencySecondsLeft = 300;

document.getElementById('emergencyBtn').addEventListener('click', openEmergency);

function openEmergency(){
  showScreen('screen-emergency');
  emergencySecondsLeft = 300;
  updateEmergencyTimerDisplay();
  document.getElementById('emergencyPhrases').innerHTML = `<p>${EMERGENCY_PHRASES[0]}</p>`;
  let phraseIdx = 0;
  clearInterval(emergencyPhraseInterval);
  emergencyPhraseInterval = setInterval(() => {
    phraseIdx = (phraseIdx + 1) % EMERGENCY_PHRASES.length;
    document.getElementById('emergencyPhrases').innerHTML = `<p>${EMERGENCY_PHRASES[phraseIdx]}</p>`;
  }, 6000);
}

document.getElementById('emergencyClose').addEventListener('click', closeEmergency);
function closeEmergency(){
  clearInterval(emergencyTimerInterval); emergencyTimerInterval = null;
  clearInterval(emergencyPhraseInterval); emergencyPhraseInterval = null;
  document.getElementById('btnStartBreathing').disabled = false;
  document.getElementById('btnStartBreathing').textContent = 'Iniciar respiração guiada';
  showAppScreen(document.querySelector('.nav-item.active')?.dataset.target || 'screen-dashboard');
  showScreen('app-shell');
}

document.getElementById('btnStartBreathing').addEventListener('click', (e) => {
  e.target.disabled = true;
  e.target.textContent = 'Respire com o círculo...';
  clearInterval(emergencyTimerInterval);
  emergencyTimerInterval = setInterval(() => {
    emergencySecondsLeft--;
    updateEmergencyTimerDisplay();
    const label = document.getElementById('breathingLabel');
    const cyclePos = (300 - emergencySecondsLeft) % 8;
    label.textContent = cyclePos < 4 ? 'Inspire' : 'Expire';
    if(emergencySecondsLeft <= 0){
      clearInterval(emergencyTimerInterval);
      e.target.textContent = 'Concluído 💚';
    }
  }, 1000);
});

function updateEmergencyTimerDisplay(){
  const m = String(Math.floor(emergencySecondsLeft / 60)).padStart(2,'0');
  const s = String(emergencySecondsLeft % 60).padStart(2,'0');
  document.getElementById('emergencyTimer').textContent = `${m}:${s}`;
}

document.querySelectorAll('.quick-action').forEach(btn => {
  btn.addEventListener('click', () => {
    closeEmergency();
    showAppScreen('screen-chat');
    addChatMessage('ai', btn.dataset.msg);
  });
});

document.getElementById('btnEmergencyToChat').addEventListener('click', () => {
  closeEmergency();
  showAppScreen('screen-chat');
});

/* -------------------------------------------------------------------------
   REGISTRO DE GATILHOS + HISTÓRICO DE RESISTÊNCIA
   (parte do fluxo de apoio do botão "Estou com vontade de apostar")
------------------------------------------------------------------------- */
let lastIdentifiedTrigger = null;

function openTriggerModal(){
  document.getElementById('triggerOverlay').classList.add('active');
}
function closeTriggerModal(){
  document.getElementById('triggerOverlay').classList.remove('active');
}
document.getElementById('btnIdentifyTrigger').addEventListener('click', openTriggerModal);
document.getElementById('btnTriggerClose').addEventListener('click', closeTriggerModal);

document.querySelectorAll('#triggerGrid .trigger-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const value = btn.dataset.value;
    lastIdentifiedTrigger = value;
    state.triggersLog.push({ date: todayKey(), time: new Date().toISOString(), trigger: value });
    saveState();
    closeTriggerModal();
    showBadgeToastCustom('⚡', 'Gatilho registrado: ' + value);
  });
});

document.getElementById('btnExerciseFromEmergency').addEventListener('click', () => {
  closeEmergency();
  showAppScreen('screen-exercises');
});

document.getElementById('btnResisted').addEventListener('click', () => {
  state.resistanceLog.push({
    date: todayKey(),
    time: new Date().toISOString(),
    trigger: lastIdentifiedTrigger,
    result: 'Resistiu',
    note: ''
  });
  lastIdentifiedTrigger = null;
  saveState();
  showBadgeToastCustom('💪', 'Você resistiu à vontade! Isso entra no seu progresso.');
  closeEmergency();
  showAppScreen('screen-dashboard');
});

// Toast reutilizando o mesmo componente visual das conquistas, mas com
// ícone/texto livres (não marca uma badge oficial, é só uma confirmação).
function showBadgeToastCustom(icon, text){
  document.getElementById('badgeToastIcon').textContent = icon;
  document.getElementById('badgeToastName').textContent = text;
  const toast = document.getElementById('badgeToast');
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3200);
}

function renderTriggerSummary(){
  const card = document.getElementById('triggerSummaryCard');
  if(!state.triggersLog.length){
    card.innerHTML = `<p class="empty-hint">Nenhum gatilho registrado ainda. Quando sentir vontade de apostar, use o botão de emergência e identifique o que a despertou.</p>`;
    return;
  }
  const counts = {};
  state.triggersLog.forEach(t => { counts[t.trigger] = (counts[t.trigger] || 0) + 1; });
  const sorted = Object.entries(counts).sort((a,b) => b[1] - a[1]).slice(0, 6);
  const max = sorted[0][1];
  card.innerHTML = sorted.map(([trigger, count]) => `
    <div class="trigger-bar-row">
      <span class="trigger-bar-label">${escapeHtml(trigger)}</span>
      <div class="trigger-bar-track"><div class="trigger-bar-fill" style="width:${Math.max(8, (count/max)*100)}%"></div></div>
      <span class="trigger-bar-count">${count}</span>
    </div>`).join('');
}

function renderResistanceHistory(){
  const card = document.getElementById('resistanceHistoryCard');
  if(!state.resistanceLog.length){
    card.innerHTML = `<p class="empty-hint">Você ainda não registrou nenhum momento de resistência. Toda vez que você resistir à vontade de apostar pelo botão de emergência, ele aparece aqui.</p>`;
    return;
  }
  const items = state.resistanceLog.slice().reverse().slice(0, 20);
  card.innerHTML = items.map(r => {
    const d = new Date(r.time);
    const dateStr = d.toLocaleDateString('pt-BR');
    const timeStr = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `
    <div class="resistance-item">
      <div class="resistance-item-top">
        <span class="resistance-date">${dateStr} · ${timeStr}</span>
        <span class="resistance-result">${escapeHtml(r.result)}</span>
      </div>
      ${r.trigger ? `<p class="resistance-trigger">Gatilho: ${escapeHtml(r.trigger)}</p>` : ''}
      ${r.note ? `<p class="resistance-note">${escapeHtml(r.note)}</p>` : ''}
    </div>`;
  }).join('');
}

/* =========================================================================
   13. PERFIL / CONFIGURAÇÕES
========================================================================= */
function renderProfile(){
  document.getElementById('profileName').textContent = state.name;
  document.getElementById('profileRisk').textContent = `Risco ${riskLabel(state.riskLevel)} · desde ${state.startDate.slice(8,10)}/${state.startDate.slice(5,7)}/${state.startDate.slice(0,4)}`;
  document.getElementById('inputName').value = state.name;
  document.getElementById('inputGoal').value = state.goal;
  document.getElementById('inputLoss').value = state.dailyLoss || '';
  document.getElementById('toggleDark').checked = state.darkMode;
}

document.getElementById('btnSaveSettings').addEventListener('click', () => {
  state.name = document.getElementById('inputName').value.trim() || state.name;
  state.goal = document.getElementById('inputGoal').value.trim() || state.goal;
  state.dailyLoss = Number(document.getElementById('inputLoss').value) || 0;
  state.darkMode = document.getElementById('toggleDark').checked;
  saveState();
  renderProfile();
  const btn = document.getElementById('btnSaveSettings');
  const original = btn.textContent;
  btn.textContent = 'Salvo ✓';
  setTimeout(() => { btn.textContent = original; }, 1500);
});

document.getElementById('btnExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `betfree-ia-progresso-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

document.getElementById('btnClear').addEventListener('click', () => {
  if(confirm('Tem certeza que deseja apagar todos os seus dados? Essa ação não pode ser desfeita.')){
    localStorage.removeItem(STORAGE_KEY);
    if(window.BFAuth && typeof window.BFAuth.resetState === 'function'){
      window.BFAuth.resetState();
    }
    location.reload();
  }
});

document.getElementById('btnSettings').addEventListener('click', () => showAppScreen('screen-profile'));

/* =========================================================================
   FAQ (landing page)
========================================================================= */
const FAQ = [
  { q: 'O BETFREE IA substitui terapia?', a: 'Não. Somos uma ferramenta de apoio diário e autoajuda. Em casos graves, é essencial buscar acompanhamento profissional (psicólogo, psiquiatra ou grupos de apoio).' },
  { q: 'Meus dados ficam salvos onde?', a: 'Seu progresso fica salvo de forma segura na sua conta (com login), além de uma cópia local no seu celular para acesso rápido. Ninguém além de você acessa os seus dados.' },
  { q: 'Preciso pagar para usar?', a: 'Não, o BETFREE IA é gratuito.' },
  { q: 'O que fazer se eu tiver uma recaída?', a: 'Registre no check-in com honestidade e converse com a IA. Recaídas fazem parte do processo — o importante é continuar tentando.' },
  { q: 'Posso usar no computador?', a: 'O app foi desenhado para celular. No computador, ele aparece centralizado simulando uma tela de smartphone.' }
];
function renderFaq(){
  const wrap = document.getElementById('faqList');
  wrap.innerHTML = FAQ.map((f, i) => `
    <div class="faq-item" data-i="${i}">
      <button class="faq-q"><span>${f.q}</span><span class="chev">+</span></button>
      <div class="faq-a"><p>${f.a}</p></div>
    </div>`).join('');
  wrap.querySelectorAll('.faq-item').forEach(item => {
    item.querySelector('.faq-q').addEventListener('click', () => item.classList.toggle('open'));
  });
}

/* =========================================================================
   14. INICIALIZAÇÃO
========================================================================= */
document.getElementById('btnStart').addEventListener('click', handleStartClick);
document.getElementById('btnStart2').addEventListener('click', handleStartClick);
function handleStartClick(){
  if(state.onboarded){ enterApp(); } else { startOnboarding(); }
}

document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => showAppScreen(btn.dataset.target));
});

function init(){
  renderFaq();
  if(state.onboarded){
    enterApp();
  } else {
    showScreen('screen-landing');
  }
}

// Este arquivo só é injetado na página pelo auth.js depois de confirmar
// login real + status "ativo" no Supabase — por isso é seguro rodar
// init() aqui. window.BFApp fica disponível para o auth.js chamar.
window.BFApp = { init };
if(!window.__BF_MANAGED_INIT__){
  init();
}

/* =========================================================================
   15. NOVO — ASSISTENTE BETFREE IA (especializado, com filtro de tema)
   Reaproveita a mesma lógica de respostas empáticas do chat (getAIResponse),
   mas antes disso filtra se a mensagem é sobre vício em apostas/apoio
   emocional relacionado. Se não for, explica educadamente sua limitação.
========================================================================= */
const ASSISTANT_ON_TOPIC_REGEX = /aposta|apostar|apostou|apostei|\bbet\b|bets\b|cassino|casino|jogo do bicho|jogos de azar|jogatina|roleta|\bslot|caça-níquel|caca-niquel|raspadinha|bingo online|vício|vicio|viciad|compulsão|compulsao|ansiedade|ansios|recaída|recaida|recair|vontade|impulso|gatilho|motivação|motivacao|motivad|controle emocional|emoç|emoc|dívida|divida|dinheiro|perder|perdi|abstinência|abstinencia|terapia|apoio|exercício|exercicio|respiração|respiracao|meta|objetivo|streak|dias sem apostar|autoestima|culpa|vergonha|solidão|solidao|sozinho|estresse|estressad|triste|desanimad|check-?in|recuper/i;

const ASSISTANT_GREETING_REGEX = /^\s*(oi|olá|ola|bom dia|boa tarde|boa noite|obrigad|valeu|grato|tudo bem|como vai|ajuda|socorro)/i;

function isAssistantOnTopic(text){
  return ASSISTANT_ON_TOPIC_REGEX.test(text) || ASSISTANT_GREETING_REGEX.test(text.trim());
}

function getAssistantResponse(raw){
  const t = raw.toLowerCase();
  if(!isAssistantOnTopic(t)){
    return `Fui criado exclusivamente para apoiar pessoas que estão tentando parar de apostar, então não posso ajudar com esse assunto. Mas se quiser conversar sobre vontade de apostar, ansiedade, recaídas, gatilhos, motivação ou estratégias para manter o controle, estou totalmente aqui pra isso. 💙`;
  }
  return getAIResponse(raw);
}

function renderAssistantIfEmpty(){
  const box = document.getElementById('assistantMessages');
  if(state.assistantChatHistory.length === 0){
    addAssistantMessage('ai', `Olá, ${state.name}. Sou o Assistente BETFREE IA, especializado exclusivamente em apoiar pessoas no processo de parar de apostar. Pode falar comigo sobre vontade de apostar, ansiedade, recaídas, gatilhos ou motivação. Como posso te ajudar agora?`, false);
  } else {
    box.innerHTML = '';
    state.assistantChatHistory.forEach(m => addAssistantMessage(m.role, m.text, false));
  }
  renderAssistantQuickReplies();
  scrollAssistantToBottom();
}

function renderAssistantQuickReplies(){
  const wrap = document.getElementById('assistantQuickReplies');
  wrap.innerHTML = QUICK_REPLIES.map(q => `<button class="qr-btn" data-q="${escapeHtml(q)}">${q}</button>`).join('');
  wrap.querySelectorAll('.qr-btn').forEach(b => {
    b.addEventListener('click', () => sendAssistantMessage(b.dataset.q));
  });
}

function addAssistantMessage(role, text, persist = true){
  const box = document.getElementById('assistantMessages');
  const div = document.createElement('div');
  div.className = `msg ${role === 'ai' ? 'msg-ai' : 'msg-user'}`;
  div.textContent = text;
  box.appendChild(div);
  if(persist){
    state.assistantChatHistory.push({ role, text, time: Date.now() });
    if(state.assistantChatHistory.length > 60) state.assistantChatHistory = state.assistantChatHistory.slice(-60);
    saveState();
  }
  scrollAssistantToBottom();
}

function scrollAssistantToBottom(){
  const box = document.getElementById('assistantMessages');
  requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
}

function showAssistantTyping(){
  const box = document.getElementById('assistantMessages');
  const div = document.createElement('div');
  div.className = 'msg-typing';
  div.id = 'assistantTypingIndicator';
  div.innerHTML = '<span></span><span></span><span></span>';
  box.appendChild(div);
  scrollAssistantToBottom();
}
function hideAssistantTyping(){
  const el = document.getElementById('assistantTypingIndicator');
  if(el) el.remove();
}

function sendAssistantMessage(text){
  if(!text.trim()) return;
  addAssistantMessage('user', text);
  document.getElementById('assistantInput').value = '';
  showAssistantTyping();
  setTimeout(() => {
    hideAssistantTyping();
    const reply = getAssistantResponse(text);
    addAssistantMessage('ai', reply);
  }, 650 + Math.random() * 500);
}

document.getElementById('assistantForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('assistantInput');
  sendAssistantMessage(input.value);
});

function openAssistant(){
  showScreen('screen-assistant');
  renderAssistantIfEmpty();
}
function closeAssistant(){
  showAppScreen(document.querySelector('.nav-item.active')?.dataset.target || 'screen-dashboard');
  showScreen('app-shell');
}
document.getElementById('btnOpenAssistant').addEventListener('click', openAssistant);
document.getElementById('assistantClose').addEventListener('click', closeAssistant);

/* =========================================================================
   16. NOVO — BLOQUEADOR INTELIGENTE DE SITES E APPS
   Por limitação de segurança dos navegadores, HTML/CSS/JS puro não consegue
   bloquear o acesso a outros sites ou aplicativos. Esta seção permite ao
   usuário organizar sua lista pessoal de bloqueio (salva localmente) e
   oferece um guia passo a passo para ativar bloqueios reais usando recursos
   nativos do dispositivo, navegador ou roteador.
========================================================================= */
function renderBlockerList(){
  const wrap = document.getElementById('blockerList');
  if(!state.blockedSites.length){
    wrap.innerHTML = `<p class="blocker-empty">Nenhum site ou app adicionado ainda.</p>`;
    return;
  }
  wrap.innerHTML = state.blockedSites.map((item, i) => `
    <div class="blocker-item">
      <span>🚫 ${escapeHtml(item)}</span>
      <button class="blocker-remove" data-i="${i}" aria-label="Remover">✕</button>
    </div>`).join('');
  wrap.querySelectorAll('.blocker-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      state.blockedSites.splice(Number(btn.dataset.i), 1);
      saveState();
      renderBlockerList();
    });
  });
}

function addBlockedSite(){
  const input = document.getElementById('blockerInput');
  const val = input.value.trim();
  if(!val) return;
  if(!state.blockedSites.includes(val)){
    state.blockedSites.push(val);
    saveState();
    renderBlockerList();
  }
  input.value = '';
  input.focus();
}

document.getElementById('blockerAddBtn').addEventListener('click', addBlockedSite);
document.getElementById('blockerInput').addEventListener('keydown', (e) => {
  if(e.key === 'Enter'){ e.preventDefault(); addBlockedSite(); }
});

const BLOCKER_GUIDES = {
  android: `
    <div class="blocker-guide-content">
      <p><strong>1.</strong> Abra Configurações → Bem-estar digital e controle parental.</p>
      <p><strong>2.</strong> Toque no app de apostas na lista de uso e defina um Timer do app com limite de 0 (bloqueia o acesso pelo resto do dia).</p>
      <p><strong>3.</strong> Para bloquear sites, use o Modo Foco e adicione o navegador às apps pausadas, ou instale um bloqueador de conteúdo como o BlockSite / Norton Family.</p>
      <p><strong>4.</strong> Se possível, peça a alguém de confiança para configurar uma senha de restrição que você mesmo não conheça.</p>
    </div>`,
  ios: `
    <div class="blocker-guide-content">
      <p><strong>1.</strong> Vá em Ajustes → Tempo de Uso → Ativar Tempo de Uso.</p>
      <p><strong>2.</strong> Toque em Restrições de Conteúdo e Privacidade → Restrições de Conteúdo → Apps e defina a classificação para bloquear apps de jogos de azar.</p>
      <p><strong>3.</strong> Em Sites, escolha "Limitar sites adultos" e adicione manualmente os domínios de apostas em "Nunca Permitir".</p>
      <p><strong>4.</strong> Defina um código de Tempo de Uso e peça para alguém de confiança guardá-lo por você.</p>
    </div>`,
  desktop: `
    <div class="blocker-guide-content">
      <p><strong>1.</strong> A forma mais confiável no computador é editar o arquivo hosts do sistema, redirecionando os domínios de apostas para 127.0.0.1.</p>
      <p><strong>Windows:</strong> edite <em>C:\\Windows\\System32\\drivers\\etc\\hosts</em> como administrador.</p>
      <p><strong>Mac:</strong> edite <em>/etc/hosts</em> pelo Terminal com <em>sudo</em>.</p>
      <p><strong>2.</strong> Como alternativa mais simples, instale uma extensão de bloqueio como BlockSite, Cold Turkey ou Freedom e adicione os sites da sua lista.</p>
      <p><strong>3.</strong> Ative o controle por senha da extensão e, se possível, deixe a senha com alguém de confiança.</p>
    </div>`,
  router: `
    <div class="blocker-guide-content">
      <p><strong>1.</strong> Acesse o painel do seu roteador (geralmente em 192.168.0.1 ou 192.168.1.1) com o usuário e senha de administrador.</p>
      <p><strong>2.</strong> Procure por "Controle Parental" ou "Filtro de Conteúdo" e adicione os domínios de apostas à lista de bloqueio, aplicando a todos os dispositivos da rede.</p>
      <p><strong>3.</strong> Como alternativa, configure um DNS com filtro, como o OpenDNS FamilyShield, nas configurações de rede do roteador.</p>
      <p><strong>4.</strong> Proteja o acesso ao painel do roteador com uma senha que você mesmo não guarde com facilidade.</p>
    </div>`
};

function renderBlockerGuide(key){
  document.getElementById('blockerGuideContent').innerHTML = BLOCKER_GUIDES[key] || '';
}

document.querySelectorAll('#blockerGuideTabs .guide-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('#blockerGuideTabs .guide-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    renderBlockerGuide(tab.dataset.guide);
  });
});

function openBlocker(){
  showScreen('screen-blocker');
  renderBlockerList();
  renderBlockerGuide('android');
}
function closeBlocker(){
  showAppScreen(document.querySelector('.nav-item.active')?.dataset.target || 'screen-dashboard');
  showScreen('app-shell');
}
document.getElementById('btnOpenBlocker').addEventListener('click', openBlocker);
document.getElementById('blockerClose').addEventListener('click', closeBlocker);

})();
