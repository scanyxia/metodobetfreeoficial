/* =========================================================================
   BETFREE IA — supabase-config.js
   -------------------------------------------------------------------------
   Preencha os dois valores abaixo com os dados do SEU projeto Supabase.
   Você encontra os dois em: painel do Supabase → Project Settings → API.

   ATENÇÃO / SEGURANÇA:
   - SUPABASE_URL e SUPABASE_ANON_KEY são valores PÚBLICOS por design.
     Eles são feitos para ficar no frontend (o "anon key" só permite o que
     as políticas de RLS liberarem — por isso o RLS configurado no arquivo
     supabase-schema.sql é o que realmente protege os dados).
   - NUNCA coloque aqui a "service_role key". Essa chave é secreta, dá
     acesso total ao banco ignorando o RLS, e jamais deve aparecer em
     código que roda no navegador.
   - A senha do administrador também NUNCA fica neste arquivo. Ela é
     cadastrada diretamente no painel do Supabase (Authentication → Users).
     Veja o passo a passo em SETUP-BETFREE-IA.md.
========================================================================= */

const SUPABASE_URL = 'https://adbsjzaeefomsqtrmyot.supabase.co/rest/v1/';
const SUPABASE_ANON_KEY = 'sb_publishable_tGQ6C1Jb9TWLgJ2hAmJsmw_gFa6YJgq';

// Cliente único, reutilizado por auth.js, script.js (via BFAuth) e admin.js
window.supabaseClient = (SUPABASE_URL.startsWith('http'))
  ? supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

if (!window.supabaseClient) {
  console.warn('[BETFREE IA] Supabase ainda não foi configurado. Edite supabase-config.js com a URL e a anon key do seu projeto.');
}
