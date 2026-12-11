import { loadCatalog } from '../api/provider.js';
import { h, icon } from '../core/dom.js';
import { router } from '../core/router.js';
import { store } from '../core/store.js';
import { toast } from '../ui/toast.js';

/**
 * Tela de login Xtream Codes.
 * Valida em player_api.php; em caso de falha mostra o motivo exato.
 * O botão de demonstração libera o catálogo local sem credenciais.
 */
export function renderLogin() {
  const saved = store.session && !store.session.demo ? store.session : { url: '', username: '', password: '' };

  const urlInput = h('input', { type: 'text', placeholder: 'http://example.com:80', value: saved.url || '', spellcheck: 'false', autocomplete: 'off' });
  const userInput = h('input', { type: 'text', placeholder: 'Usuário', value: saved.username || '', spellcheck: 'false', autocomplete: 'username' });
  const passInput = h('input', { type: 'password', placeholder: 'Senha', value: saved.password || '', autocomplete: 'current-password' });
  const btn = h('button', { class: 'login-btn', type: 'submit' }, 'ENTRAR');
  const msg = h('div', { class: 'login-msg hidden' });

  const showMsg = (text, type = 'error') => {
    msg.className = `login-msg ${type === 'error' ? 'is-error' : 'is-ok'}`;
    msg.innerHTML = `${icon(type === 'error' ? 'info' : 'check')}<span></span>`;
    msg.querySelector('span').textContent = text;
  };

  const setBusy = (busy) => {
    btn.disabled = busy;
    btn.innerHTML = busy ? '<span class="spinner"></span>' : 'ENTRAR';
  };

  const submit = async (e) => {
    e?.preventDefault();
    const url = urlInput.value.trim();
    const username = userInput.value.trim();
    const password = passInput.value;

    if (!url) { showMsg('Informe a URL do painel Xtream Codes.'); urlInput.focus(); return; }
    if (!username || !password) { showMsg('Informe usuário e senha da sua assinatura.'); (username ? passInput : userInput).focus(); return; }

    setBusy(true);
    showMsg('Conectando ao painel…', 'ok');
    const session = { url, username, password, demo: false };
    try {
      await loadCatalog(session);
      store.setSession(session);
      toast('Conectado. Bem-vindo!', { iconName: 'check' });
      router.go('home');
    } catch (err) {
      showMsg(err?.message || 'Não foi possível entrar. Confira os dados e tente novamente.');
      setBusy(false);
    }
  };

  const demo = async () => {
    setBusy(true);
    const session = { url: 'demo.local', username: 'demonstração', password: '', demo: true };
    try {
      await loadCatalog(session);
      store.setSession(session);
      router.go('home');
    } catch (err) {
      showMsg(err?.message || 'Falha ao abrir a demonstração.');
      setBusy(false);
    }
  };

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
    h('div', { class: 'login-title' }, 'XTREAM CODES', h('span', { class: 'play' })),
    h('div', { class: 'login-sub' }, 'PRIME ON'),
    form,
    h('div', { class: 'login-foot' },
      h('button', { class: 'login-link', type: 'button', onClick: demo }, 'Entrar em modo demonstração'),
      h('span', { class: 'login-link', style: { textDecoration: 'none', cursor: 'default' } }, 'v1.0')),
    h('p', { class: 'login-note' }, 'Suas credenciais ficam salvas apenas neste aparelho. A URL deve apontar para o painel Xtream Codes (player_api.php).'));

  const el = h('div', { class: 'screen' },
    h('div', { class: 'login' }, card));

  // Enter em qualquer campo envia o formulário
  [urlInput, userInput, passInput].forEach((i) => i.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit(e);
  }));

  requestAnimationFrame(() => (urlInput.value ? (userInput.value ? passInput : userInput) : urlInput).focus());
  return el;
}
