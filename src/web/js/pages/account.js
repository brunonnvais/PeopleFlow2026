// b5 — Senha da própria pessoa (v2.4 6.6): trocar (obrigatória na provisória — L4 — e a cada 90 dias — L7; ou quando
// quiser), "esqueci a senha" (L5) e redefinir pelo link do e-mail. Sem regra aqui: política, validade e limite de
// tentativas são do servidor; a tela mostra as regras para ajudar e repete o que o servidor responder.
import { el } from '../dom.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson } from '../api.js';
import { themeToggle } from '../components/theme-toggle.js';
import { withPasswordToggle } from '../components/password-toggle.js';
import { loginBrand } from '../components/login-brand.js';

const RULES = [
  'De 12 a 200 caracteres.',
  'Pelo menos uma letra maiúscula, uma minúscula, um número e um caractere especial (ex.: ! @ # $ %).',
  'Não pode conter o seu usuário (a parte do e-mail antes do "@").',
  'Não pode ser igual a nenhuma das 5 últimas senhas.',
];

const rulesList = (id) =>
  el(
    'ul',
    { id, class: 'pf-password-rules' },
    RULES.map((rule) => el('li', {}, [rule])),
  );

/** Campo de senha com rótulo e mensagem de erro própria. */
function passwordField(id, label, autocomplete, describedBy = []) {
  const input = el('input', {
    id,
    name: id,
    type: 'password',
    autocomplete,
    maxlength: '200',
    'aria-describedby': [...describedBy, `${id}-erro`].join(' '),
  });
  const error = el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' });
  return { input, node: el('div', { class: 'pf-field' }, [el('label', { for: id }, [label]), withPasswordToggle(input), error]) };
}

/** Erros do servidor por campo (novaSenha, senhaAtual, token) + resumo. */
function showErrors(status, body, inputs) {
  status.fieldErrors({
    errors: body?.erros ?? [],
    inputs,
    idOf: (campo) => ({ novaSenha: 'pf-senha-nova', senhaAtual: 'pf-senha-atual' })[campo] ?? campo,
    fallback: body?.error ?? 'Não foi possível salvar. Tente novamente.',
    // Vários erros do mesmo campo são regras da senha, não campos diferentes (QA do b5).
    title: (marked) =>
      marked.length > 1 && marked.every((item) => item.campo === 'novaSenha') ? `A nova senha não atende a ${marked.length} regras:` : null,
  });
}

/**
 * Trocar a senha. `user.trocaDeSenha` = 'provisoria' | 'expirada' → troca obrigatória (o servidor não deixa navegar).
 * @param {{ user: object, navigate: Function }} context
 */
export function changePasswordPage({ user, navigate }) {
  const reason = user?.trocaDeSenha ?? null;
  const intro =
    reason === 'provisoria'
      ? 'Este é o seu primeiro acesso: troque a senha provisória por uma senha sua para continuar.'
      : reason === 'expirada'
        ? 'A sua senha passou de 90 dias e precisa ser trocada para continuar (política interna da Serbom).'
        : 'Escolha uma nova senha.';
  const status = createStatusRegion();
  const current = passwordField('pf-senha-atual', reason === 'provisoria' ? 'Senha provisória' : 'Senha atual', 'current-password');
  const next = passwordField('pf-senha-nova', 'Nova senha', 'new-password', ['pf-senha-regras']);
  const confirm = passwordField('pf-senha-confirmacao', 'Repita a nova senha', 'new-password');
  const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Trocar a senha']);
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    current.node,
    next.node,
    rulesList('pf-senha-regras'),
    confirm.node,
    el('div', { class: 'pf-form-actions' }, [save]),
  ]);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    status.clear();
    if (next.input.value !== confirm.input.value) {
      status.fieldErrors({
        errors: [{ campo: 'pf-senha-confirmacao', mensagem: 'A confirmação é diferente da nova senha.' }],
        inputs: { 'pf-senha-confirmacao': confirm.input },
        idOf: (campo) => campo,
        fallback: 'A confirmação é diferente da nova senha.',
      });
      return;
    }

    save.disabled = true;
    const { status: code, body } = await requestJson('POST', '/api/senha', {
      senhaAtual: current.input.value,
      novaSenha: next.input.value,
    });
    save.disabled = false;
    if (code === 204 || code === 200) {
      for (const field of [current, next, confirm]) field.input.value = '';
      navigate('/', { notice: 'Senha trocada. As outras sessões foram encerradas.', refreshUser: true });
      return;
    }

    showErrors(status, body, { senhaAtual: current.input, novaSenha: next.input });
  });

  return [
    el('h1', {}, [reason ? 'Troque a sua senha' : 'Trocar a senha']),
    el('p', reason ? { class: 'pf-d10', role: 'note' } : { class: 'pf-muted' }, [intro]),
    status.node,
    form,
  ];
}

/** Tela pública: pedir o link (a resposta é a mesma exista ou não o e-mail). */
export function forgotPasswordPage() {
  const status = createStatusRegion();
  const email = el('input', { id: 'pf-esqueci-email', name: 'email', type: 'email', autocomplete: 'username', maxlength: '254' });
  const send = el('button', { type: 'submit', class: 'pf-button pf-button--login' }, ['Enviar o link']);
  const done = el('p', { class: 'pf-login-info', role: 'status', hidden: '' });
  const form = el('form', { class: 'pf-login-form', novalidate: '' }, [
    el('label', { for: email.id }, ['E-mail corporativo']),
    email,
    send,
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    status.clear();
    if (email.value.trim() === '') {
      status.error('Informe o seu e-mail corporativo.');
      email.focus();
      return;
    }

    send.disabled = true;
    const { status: code, body } = await requestJson('POST', '/api/senha/esqueci', { email: email.value });
    send.disabled = false;
    if (code === 202) {
      done.textContent = body.mensagem;
      done.hidden = false;
      form.hidden = true;
      return;
    }

    status.error(code === 0 ? 'Não foi possível conectar ao servidor.' : (body?.error ?? 'Não foi possível enviar agora.'));
  });

  return [
    el('section', { class: 'pf-login-card', 'aria-labelledby': 'pf-esqueci-titulo' }, [
      loginBrand(),
      el('h1', { id: 'pf-esqueci-titulo' }, ['Esqueci a senha']),
      el('p', { class: 'pf-muted' }, [
        'Informe o e-mail do seu acesso. Se ele estiver cadastrado, você recebe um link para criar uma nova senha.',
      ]),
      status.node,
      form,
      done,
      el('p', {}, [el('a', { href: '/login', 'data-link': '' }, ['Voltar ao login'])]),
      themeToggle('pf-login-theme'), // 1.1-T (revisão): o mesmo cartão do login; no fim do DOM, no canto pelo CSS
    ]),
  ];
}

/** Tela pública: criar a nova senha pelo link (o token vem no fragmento "#token=", que o servidor nunca recebe na URL). */
export function resetPasswordPage({ navigate }) {
  const token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') ?? '';
  const status = createStatusRegion();
  const next = passwordField('pf-senha-nova', 'Nova senha', 'new-password', ['pf-senha-regras']);
  const confirm = passwordField('pf-senha-confirmacao', 'Repita a nova senha', 'new-password');
  const save = el('button', { type: 'submit', class: 'pf-button pf-button--login' }, ['Criar a senha']);
  const form = el('form', { class: 'pf-login-form', novalidate: '' }, [next.node, rulesList('pf-senha-regras'), confirm.node, save]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    status.clear();
    if (next.input.value !== confirm.input.value) {
      status.error('A confirmação é diferente da nova senha.');
      confirm.input.focus();
      return;
    }

    save.disabled = true;
    const { status: code, body } = await requestJson('POST', '/api/senha/redefinir', { token, novaSenha: next.input.value });
    save.disabled = false;
    if (code === 204) {
      window.history.replaceState(null, '', '/redefinir-senha'); // tira o token do endereço
      navigate('/login', { notice: 'Senha criada. Entre com a nova senha.' });
      return;
    }

    if (body?.campo === 'token') {
      status.error(body.error, [el('a', { href: '/esqueci-senha', 'data-link': '' }, ['Pedir um novo link'])]);
      return;
    }

    showErrors(status, body, { novaSenha: next.input });
  });

  const newLink = () => el('p', {}, [el('a', { href: '/esqueci-senha', 'data-link': '' }, ['Pedir um novo link'])]);
  const content = el('div', {}, [el('p', { class: 'pf-muted', role: 'status' }, ['Conferindo o link…'])]);
  if (!token) {
    content.replaceChildren(
      el('p', { class: 'pf-login-alert', role: 'alert' }, ['Link incompleto. Abra o link do e-mail de novo ou peça outro.']),
      newLink(),
    );
  } else {
    // Link usado ou vencido: a mensagem já ao abrir, sem o formulário (QA do b5). Conferir não gasta o link.
    requestJson('POST', '/api/senha/redefinir/verificar', { token }).then(({ status: code, body }) => {
      if (code === 204) {
        content.replaceChildren(status.node, form);
        next.input.focus();
        return;
      }

      const message =
        code === 0 ? 'Não foi possível conectar ao servidor. Tente de novo.' : (body?.error ?? 'Não foi possível conferir o link.');
      content.replaceChildren(el('p', { class: 'pf-login-alert', role: 'alert' }, [message]), newLink());
    });
  }

  return [
    el('section', { class: 'pf-login-card', 'aria-labelledby': 'pf-redefinir-titulo' }, [
      loginBrand(),
      el('h1', { id: 'pf-redefinir-titulo' }, ['Criar uma nova senha']),
      content,
      themeToggle('pf-login-theme'), // 1.1-T (revisão)
    ]),
  ];
}
