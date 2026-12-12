import { demoSession, loadCatalog } from '../api/provider.js';
import { savedUsers, forgetUser } from '../core/accounts.js';
import { tapQuickAccess, television } from '../core/device.js';
import { h, icon, clear } from '../core/dom.js';
import { router } from '../core/router.js';
import { XtreamError } from '../api/xtream.js';
import { toast } from '../ui/toast.js';
import { loadingScreen } from '../ui/states.js';

function quickAccess() {
  const props = tapQuickAccess ? {
    href: 'https://wa.link/dlcvup', target: globalThis.PrimeNative ? null : '_blank', rel: 'noopener noreferrer',
    'aria-label': 'QR Code — Acesso rápido. Abrir link do WhatsApp',
  } : { role: 'img', 'aria-label': 'QR Code — Acesso rápido. Escaneie com o celular' };
  return h(tapQuickAccess ? 'a' : 'div', { class: 'login-qr', ...props },
    h('strong', {}, 'QR CODE'), h('span', {}, 'ACESSO RÁPIDO'),
    h('div', { class: 'login-qr-code' },
      h('img', { src: './assets/img/wa-link-dlcvup-qr.png', alt: '', draggable: 'false' })));
}

/**
 * Tela de login Xtream Codes.
 * Valida em player_api.php; em caso de falha mostra o motivo exato.
 * O botão de demonstração libera o catálogo local sem credenciais.
 */
export function renderLogin(initialError = '') {
  const login = h('div', { class: 'login login--fixed' });
  const urlInput = h('input', { type: 'text', focusable: true, placeholder: 'https://example.com:443', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'none' });
  const userInput = h('input', { type: 'text', focusable: true, placeholder: 'Usuário', spellcheck: 'false', autocomplete: 'username', autocapitalize: 'none' });
  const passInput = h('input', { type: 'password', focusable: true, placeholder: 'Senha', autocomplete: 'current-password' });
  const btn = h('button', { class: 'login-btn', focusable: true, type: 'submit' }, 'ENTRAR');
  const demo = h('button', { class: 'login-link', focusable: true, type: 'button', onClick: () => connect(demoSession) }, 'Entrar em modo demonstração');
  const msg = h('div', { class: 'login-msg hidden', role: 'status' });
  const users = h('button', {
    type: 'button', class: 'login-users', focusable: true, 'aria-haspopup': 'dialog', onClick: openUsers,
  }, h('span', { html: icon('user') }), 'USUÁRIOS');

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
    h('div', { class: 'login-submit' }, btn, users),
    msg);

  const card = h('div', { class: 'login-card' },
    h('div', { class: 'login-title' }, 'XTREAM CODES'),
    h('div', { class: 'login-sub' }, 'PRIME ON'),
    form,
    h('div', { class: 'login-foot' },
      demo,
      h('span', { class: 'login-link', style: { textDecoration: 'none', cursor: 'default' } }, 'v1.1.7')),
    h('p', { class: 'login-note' }, 'Prefira HTTPS. Seus acessos ficam salvos neste aparelho. Para removê-los, abra Usuários.'));

  login.appendChild(card);
  // Na TV o QR tem sua própria coluna, dentro da área segura. No celular
  // acompanha o cartão e continua protegido pelo inert da lista de usuários.
  (television ? login : card).appendChild(quickAccess());
  const el = h('div', { class: 'screen' }, login);
  let panel;
  let lastField = urlInput;
  function dismissUsers() {
    if (!panel) return false;
    panel.remove();
    panel = null;
    card.removeAttribute('inert');
    users.focus({ preventScroll: true });
    return true;
  }
  el.dismissUsers = dismissUsers;

  function openUsers() {
    if (panel || btn.disabled) return;
    panel = accountPanel(user => {
      dismissUsers();
      // Em caso de rejeição, permitir corrigir a senha sem exibir a anterior.
      urlInput.value = user.url;
      userInput.value = user.username;
      passInput.value = '';
      connect(user);
    }, dismissUsers);
    card.setAttribute('inert', '');
    login.appendChild(panel);
    panel.querySelector('.users-back').focus({ preventScroll: true });
  }

  card.addEventListener('keydown', event => {
    const input = event.target;
    if (event.key === 'ArrowLeft' && input !== users) {
      if (input.tagName === 'INPUT' && input.selectionEnd !== 0) return;
      lastField = input;
      users.focus({ preventScroll: true });
    } else if (event.key === 'ArrowRight' && input === users) {
      lastField.focus({ preventScroll: true });
    } else return;
    event.preventDefault();
  });

  // Manter o centro do formulário, inclusive em WebViews que redimensionam
  // a área visível durante a digitação. Rotacionar ainda recalcula o tamanho.
  const viewport = document.querySelector('meta[name="viewport"]');
  const initialViewport = viewport.content;
  viewport.content = `${initialViewport}, interactive-widget=overlays-content`;
  globalThis.PrimeNative?.setLoginMode?.(true);
  let width, height;
  function fixHeight() {
    // Uma pequena mudança de altura (barras do sistema ou saída HDMI) não
    // é o teclado. Não congelar a primeira medida, ainda durante a abertura.
    if (width === innerWidth && card.querySelector('input:focus') && (!television || innerHeight < height * .8)) return;
    width = innerWidth;
    height = innerHeight;
    login.style.height = `${height}px`;
    if (television) {
      login.classList.toggle('login--compact', width / height >= 2);
      login.classList.toggle('login--short', width / height >= 2.3);
      return;
    }
    const stacked = width <= 530 && height >= 540;
    login.classList.toggle('login--stacked', stacked);
    login.classList.toggle('login--compact', height <= 420 || (stacked && height <= 630));
    login.classList.toggle('login--short', height <= 350 || width / height >= 2.3);
  }
  fixHeight();
  window.addEventListener('resize', fixHeight);
  el.__destroy = () => {
    window.removeEventListener('resize', fixHeight);
    viewport.content = initialViewport;
    globalThis.PrimeNative?.setLoginMode?.(false);
  };
  requestAnimationFrame(() => { if (!panel) urlInput.focus({ preventScroll: true }); });
  return el;
}

function accountPanel(choose, dismiss) {
  const list = h('div', { class: 'users-list' });
  const back = h('button', { class: 'users-back', type: 'button', focusable: true, onClick: dismiss }, 'Voltar');
  const panel = h('div', { class: 'users-layer', role: 'dialog', 'aria-label': 'Usuários', 'aria-modal': 'true' },
    h('div', { class: 'login-card users-panel' },
      h('div', { class: 'section-head' }, h('h2', { class: 'login-title' }, 'USUÁRIOS'), back), list));
  panel.addEventListener('click', e => { if (e.target === panel) dismiss(); });
  panel.addEventListener('keydown', e => {
    if (e.key === 'Tab') {
      const buttons = [...panel.querySelectorAll('button:not(:disabled)')];
      const next = buttons.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1);
      buttons[(next + buttons.length) % buttons.length].focus();
      e.preventDefault();
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      dismiss();
    }
  });

  function paint(accounts, focus = 0) {
    if (!panel.isConnected) return;
    clear(list);
    if (!accounts.length) {
      list.appendChild(h('p', { class: 'users-empty' }, 'Nenhum usuário salvo. Entre com sua conta para adicioná-la.'));
      back.focus();
      return;
    }
    for (const [index, user] of accounts.entries()) {
      const select = h('button', {
        class: 'users-select', type: 'button', focusable: true, onClick: () => choose(user),
      }, h('span', { class: 'truncate' }, user.username), h('small', { class: 'truncate' }, user.url));
      let confirm = false;
      const remove = h('button', {
        class: 'users-remove', type: 'button', focusable: true,
        onBlur: () => { confirm = false; remove.textContent = 'Remover'; },
        onClick: async () => {
          if (!confirm) {
            confirm = true;
            remove.textContent = 'Confirmar';
            return;
          }
          remove.disabled = true;
          try { paint(await forgetUser(user), index); }
          catch {
            remove.disabled = false;
            remove.focus();
            toast('Não foi possível remover este usuário.', { iconName: 'info' });
          }
        },
      }, 'Remover');
      list.appendChild(h('div', { class: 'users-row' }, select, remove));
    }
    list.children[Math.min(focus, accounts.length - 1)].firstElementChild.focus();
  }
  savedUsers().then(users => paint(users)).catch(() => {
    list.appendChild(h('p', { class: 'users-empty' }, 'Não foi possível abrir os acessos salvos.'));
  });
  return panel;
}
