// Tela de login (guia da casa, seção 7; identidade F-10): cartão no tema da tela (escuro por padrão; claro pelo botão, 1.1-T).
// JavaScript puro (opção A — F-02). A senha nunca é guardada nem registrada; o erro é sempre genérico (vem do servidor).
// b5: login pelo e-mail corporativo (L3); "Esqueci a senha" (L5) leva ao pedido do link.
import { el } from '../dom.js';
import { login } from '../api.js';
import { themeToggle } from '../components/theme-toggle.js';
import { withPasswordToggle } from '../components/password-toggle.js';

/** @param {{ onSuccess: () => void, notice?: string|null }} options */
export function loginPage({ onSuccess, notice = null }) {
  const loginInput = el('input', { id: 'pf-login', name: 'login', type: 'text', autocomplete: 'username', required: '', maxlength: '100' });
  const passwordInput = el('input', {
    id: 'pf-password',
    name: 'password',
    type: 'password',
    autocomplete: 'current-password',
    required: '',
    maxlength: '200',
  });
  const message = el('div', { class: 'pf-login-alert', role: 'alert', hidden: '' });
  const submit = el('button', { type: 'submit', class: 'pf-button pf-button--login' }, ['Acessar']);

  const form = el('form', { class: 'pf-login-form', novalidate: '' }, [
    el('label', { for: 'pf-login' }, ['Usuário (e-mail corporativo)']),
    loginInput,
    el('label', { for: 'pf-password' }, ['Senha']),
    withPasswordToggle(passwordInput),
    message,
    submit,
  ]);

  const showMessage = (text) => {
    message.textContent = text;
    message.hidden = false;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) {
      return; // um clique = uma tentativa
    }

    if (loginInput.value.trim() === '' || passwordInput.value === '') {
      showMessage('Informe usuário e senha.');
      (loginInput.value.trim() === '' ? loginInput : passwordInput).focus();
      return;
    }

    submit.disabled = true;
    submit.textContent = 'Entrando…';
    message.hidden = true;
    try {
      const result = await login(loginInput.value, passwordInput.value);
      if (result.ok) {
        passwordInput.value = '';
        onSuccess();
        return;
      }

      showMessage(result.message);
      passwordInput.value = '';
      passwordInput.focus();
    } catch {
      showMessage('Não foi possível conectar ao servidor. Tente novamente.');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Acessar';
    }
  });

  return [
    el('section', { class: 'pf-login-card', 'aria-labelledby': 'pf-login-title' }, [
      // 1.1-T: logo do kit para cada fundo (escuro: "People" branco; claro: Tinta e Petróleo); o CSS mostra o do tema
      el('p', { class: 'pf-login-brand' }, [
        el('img', {
          class: 'pf-login-logo pf-logo-escuro',
          src: '/img/peopleflow-logo-horizontal-escuro.svg',
          alt: 'PeopleFlow · Gestão de Pessoas',
          width: '300',
          height: '59',
        }),
        el('img', {
          class: 'pf-login-logo pf-logo-claro',
          src: '/img/peopleflow-logo-horizontal-claro.svg',
          alt: 'PeopleFlow · Gestão de Pessoas',
          width: '300',
          height: '59',
        }),
      ]),
      el('h1', { id: 'pf-login-title' }, ['Entrar']),
      ...(notice ? [el('p', { class: 'pf-login-info', role: 'status' }, [notice])] : []),
      form,
      el('p', { class: 'pf-login-links' }, [el('a', { href: '/esqueci-senha', 'data-link': '' }, ['Esqueci a senha'])]),
      // 1.1-T: no fim do DOM (o leitor de tela lê antes o título e o formulário); no canto do cartão pelo CSS
      themeToggle('pf-login-theme'),
    ]),
  ];
}
