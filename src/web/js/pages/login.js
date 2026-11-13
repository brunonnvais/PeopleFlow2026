// Tela de login. ui-login-v2 (13/11/2026): visual aprovado pelo Bruno, tela cheia em duas colunas. À esquerda, a
// apresentação (escura); à direita, o acesso (clara). No celular, empilha: a apresentação, compacta, fica em cima. A tela
// tem visual próprio: o tema claro/escuro do resto do sistema não muda aqui. Só a apresentação mudou: o envio, as
// mensagens (as de erro vêm do servidor, sempre genéricas), a trilha de logins e o "Esqueci a senha" são os mesmos.
// JavaScript puro (opção A — F-02). A senha nunca é guardada nem registrada.
// Versão final (13/11): arte animada em SVG atrás do texto (components/login-art.js), parada com prefers-reduced-motion.
// b5: login pelo e-mail corporativo (L3); "Recuperar senha" (L5) leva ao pedido do link.
// Selo "HOMOLOGAÇÃO": o CSS o mostra quando o app.js marca <html data-faixa> com a mesma resposta (/api/ambiente) que liga
// a faixa da homologação (b10). Fora da homologação, não aparece.
import { el } from '../dom.js';
import { login } from '../api.js';
import { withPasswordToggle } from '../components/password-toggle.js';
import { loginArt } from '../components/login-art.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Ícone de entrada (porta com seta), decorativo. */
function enterIcon() {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'pf-entrada-icone');
  for (const d of ['M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', 'M10 17l5-5-5-5', 'M15 12H3']) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** Linha "Verbo → complemento" da apresentação. */
const flowLine = (verb, complement) =>
  el('li', {}, [el('b', {}, [verb]), el('span', { class: 'pf-entrada-seta', 'aria-hidden': 'true' }, ['→']), el('span', {}, [complement])]);

/** @param {{ onSuccess: () => void, notice?: string|null }} options */
export function loginPage({ onSuccess, notice = null }) {
  const loginInput = el('input', {
    id: 'pf-login',
    name: 'login',
    type: 'text', // o que o servidor aceita como login não muda (L3); o inputmode só traz o teclado de e-mail no celular
    inputmode: 'email',
    autocomplete: 'username',
    autocapitalize: 'none',
    spellcheck: 'false',
    placeholder: 'nome@serbom.com.br',
    required: '',
    maxlength: '100',
  });
  const passwordInput = el('input', {
    id: 'pf-password',
    name: 'password',
    type: 'password',
    autocomplete: 'current-password',
    required: '',
    maxlength: '200',
  });
  const message = el('div', { class: 'pf-login-alert pf-entrada-erro', role: 'alert', hidden: '' });
  const submitLabel = el('span', {}, ['Entrar']);
  const submit = el('button', { type: 'submit', class: 'pf-entrada-botao' }, [enterIcon(), submitLabel]);
  const passwordField = withPasswordToggle(passwordInput);

  const form = el('form', { class: 'pf-login-form pf-entrada-form', novalidate: '' }, [
    el('div', { class: 'pf-entrada-campo' }, [el('label', { for: 'pf-login' }, ['E-mail']), loginInput]),
    el('div', { class: 'pf-entrada-campo' }, [el('label', { for: 'pf-password' }, ['Senha']), passwordField]),
    message,
    submit,
  ]);

  // Com erro: caixa acima do botão e borda do campo de senha em destaque (só apresentação).
  const showMessage = (text) => {
    message.textContent = text;
    message.hidden = false;
    passwordField.classList.add('pf-entrada-senha--erro');
    passwordInput.setAttribute('aria-invalid', 'true');
  };

  const clearMessage = () => {
    message.hidden = true;
    passwordField.classList.remove('pf-entrada-senha--erro');
    passwordInput.removeAttribute('aria-invalid');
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
    submitLabel.textContent = 'Entrando…';
    clearMessage();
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
      submitLabel.textContent = 'Entrar';
    }
  });

  return [
    el('div', { class: 'pf-entrada' }, [
      el('section', { class: 'pf-entrada-apresentacao', 'aria-label': 'PeopleFlow' }, [
        loginArt(), // arte animada (decorativa), atrás do texto
        // Logo do kit para fundo escuro: marca, "People" branco e "Flow" verde-água
        el('p', { class: 'pf-entrada-marca' }, [
          el('img', { src: '/img/peopleflow-logo-horizontal-compacto-escuro.svg', alt: 'PeopleFlow', width: '205', height: '40' }),
        ]),
        el('div', { class: 'pf-entrada-chamada' }, [
          el('p', { class: 'pf-entrada-sobretitulo' }, ['Gestão de pessoas · DP e RH']),
          el('h2', { class: 'pf-entrada-titulo' }, ['Da admissão à folha conferida.']),
          el('p', { class: 'pf-entrada-texto' }, [
            'Colaboradores, estrutura, solicitações e custo de pessoal, com aprovação em duas etapas, histórico de cada alteração e acesso por perfil.',
          ]),
          el('ul', { class: 'pf-entrada-fluxos' }, [
            flowLine('Solicitar', 'aprovar'),
            flowLine('Cadastrar', 'conferir'),
            flowLine('Importar', 'liberar'),
          ]),
        ]),
        el('p', { class: 'pf-entrada-rodape' }, ['Grupo Serbom']),
      ]),
      el('section', { class: 'pf-entrada-acesso', 'aria-labelledby': 'pf-login-title' }, [
        el('p', { class: 'pf-entrada-selo' }, ['HOMOLOGAÇÃO']),
        el('div', { class: 'pf-entrada-bloco' }, [
          el('div', { class: 'pf-entrada-cabecalho' }, [
            el('h1', { id: 'pf-login-title' }, ['Entrar no PeopleFlow']),
            el('p', {}, ['Use o seu e-mail corporativo do Grupo Serbom.']),
          ]),
          ...(notice ? [el('p', { class: 'pf-login-info', role: 'status' }, [notice])] : []),
          form,
          el('p', { class: 'pf-entrada-ajuda' }, [
            'Esqueceu a senha ou não tem acesso? ',
            el('a', { href: '/esqueci-senha', 'data-link': '' }, ['Recuperar senha']),
            ' ou procure a T.I. (ramal 6422). Cada entrada fica registrada no histórico de acessos.',
          ]),
        ]),
      ]),
    ]),
  ];
}
