// 1.1-olho-senha: botão "olhinho" para mostrar ou ocultar a senha. Um componente só, usado em todos os campos de senha
// (login, trocar e redefinir). É um <button type="button">: funciona pelo teclado (Tab, Enter, Espaço) e não envia o
// formulário. Cada campo tem o seu botão e alterna sozinho. Só muda o tipo do campo: nenhuma regra nem validação.
const SVG = 'http://www.w3.org/2000/svg';

const ICONS = {
  // olho aberto: "mostrar"
  show: ['M1.5 12s3.8-7 10.5-7 10.5 7 10.5 7-3.8 7-10.5 7S1.5 12 1.5 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  // olho riscado: "ocultar"
  hide: ['M1.5 12s3.8-7 10.5-7 10.5 7 10.5 7-3.8 7-10.5 7S1.5 12 1.5 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M3 3l18 18'],
};

function icon(kind) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of ICONS[kind]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/**
 * Envolve um campo de senha com o botão de mostrar/ocultar.
 * @param {HTMLInputElement} input campo type="password" com id
 * @returns {HTMLElement} o bloco (campo + botão) para pôr no lugar do campo
 */
export function withPasswordToggle(input) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pf-password-toggle';
  button.setAttribute('aria-controls', input.id);

  const render = () => {
    const visible = input.type === 'text';
    button.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
    button.setAttribute('aria-pressed', visible ? 'true' : 'false');
    button.replaceChildren(icon(visible ? 'hide' : 'show'));
  };

  button.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    render();
  });
  render();
  const wrapper = document.createElement('div');
  wrapper.className = 'pf-password';
  wrapper.append(input, button);
  return wrapper;
}
