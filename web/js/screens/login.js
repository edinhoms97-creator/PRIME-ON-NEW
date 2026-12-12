import { demoSession, loadCatalog } from '../api/provider.js';
import { h, icon } from '../core/dom.js';
import { router } from '../core/router.js';
import { XtreamError } from '../api/xtream.js';
import { brandLogo } from '../ui/brand.js';
import { toast } from '../ui/toast.js';
import { loadingScreen } from '../ui/states.js';

/**
 * Tela de login Xtream Codes.
 * Valida em player_api.php; em caso de falha mostra o motivo exato.
 * O botão de demonstração libera o catálogo local sem credenciais.
 */
export function renderLogin(initialError = '') {
  const login = h('div', { class: 'login' });
  const urlInput = h('input', { type: 'text', focusable: true, placeholder: 'https://example.com:443', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'none' });
  const userInput = h('input', { type: 'text', focusable: true, placeholder: 'Usuário', spellcheck: 'false', autocomplete: 'username', autocapitalize: 'none' });
  const passInput = h('input', { type: 'password', focusable: true, placeholder: 'Senha', autocomplete: 'current-password' });
  const btn = h('button', { class: 'login-btn', focusable: true, type: 'submit' }, 'ENTRAR');
  const demo = h('button', { class: 'login-link', focusable: true, type: 'button', onClick: () => connect(demoSession) }, 'Entrar em modo demonstração');
  const msg = h('div', { class: 'login-msg hidden', role: 'status' });

  const showMsg = (text, type = 'error') => {
    msg.className = `login-msg ${type === 'error' ? 'is-error' : 'is-ok'}`;
    msg.innerHTML = `${icon(type === 'error' ? 'info' : 'check')}<span></span>`;
    msg.querySelector('span').textContent = text;
  };

  if (initialError) showMsg(initialError);

  async function connect(session) {
    if (btn.disabled) return;
    btn.disabled = demo.disabled = true;
    const loading = loadingScreen(session.demo ? 'Abrindo demonstração…' : 'Carregando playlist…');
    login.replaceWith(loading);
    try {
      await loadCatalog(session);
      passInput.value = '';
      if (!session.demo) toast('Conectado. Bem-vindo!');
      router.go('home', { replace: true });
    } catch (err) {
      showMsg(err instanceof XtreamError ? err.message : 'Não foi possível entrar. Confira os dados e tente novamente.');
      btn.disabled = demo.disabled = false;
      loading.replaceWith(login);
      btn.focus({ preventScroll: true });
    }
  }

  function submit(e) {
    e.preventDefault();
    const url = urlInput.value.trim();
    const username = userInput.value.trim();
    const password = passInput.value;
    if (!url) { showMsg('Informe a URL do painel Xtream Codes.'); urlInput.focus(); return; }
    if (!username || !password) { showMsg('Informe usuário e senha da sua assinatura.'); (username ? passInput : userInput).focus(); return; }
    connect({ url, username, password });
  }

  const form = h('form', { class: 'login-form', onSubmit: submit },
    h('label', { class: 'field' },
      h('span', { class: 'field-ico', html: icon('link') }),
      h('span', { class: 'field-body' },
        h('span', { class: 'field-label' }, 'URL'), urlInput)),
    h('label', { class: 'field' },
      h('span', { class: 'field-ico', html: icon('user') }),
      h('span', { class: 'field-body' },
        h('span', { class: 'field-label' }, 'Usuário'), userInput)),
    h('label', { class: 'field' },
      h('span', { class: 'field-ico', html: icon('lock') }),
      h('span', { class: 'field-body' },
        h('span', { class: 'field-label' }, 'Senha'), passInput)),
    btn,
    msg);

  const card = h('div', { class: 'login-card' },
    h('div', { class: 'login-title' }, brandLogo(), 'XTREAM CODES'),
    h('div', { class: 'login-sub' }, 'PRIME ON'),
    form,
    h('div', { class: 'login-foot' },
      demo,
      h('span', { class: 'login-link', style: { textDecoration: 'none', cursor: 'default' } }, 'v1.1.2')),
    h('p', { class: 'login-note' }, 'Use o host ou a URL do painel Xtream Codes. Prefira HTTPS. A sessão fica neste aparelho ou, na web, nesta aba.'));

  login.appendChild(card);
  const el = h('div', { class: 'screen' }, login);

  requestAnimationFrame(() => urlInput.focus());
  return el;
}
