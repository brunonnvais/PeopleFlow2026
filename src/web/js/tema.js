// 1.1-T — Aplica o tema salvo ANTES da pintura (sem "piscar" o escuro). Arquivo próprio porque a CSP não aceita script
// embutido; carregado sem "module" no <head>, depois da meta color-scheme. Padrão: escuro (F-10); só "claro" muda algo.
try {
  if (window.localStorage.getItem('pf-tema') === 'claro') {
    document.documentElement.dataset.tema = 'claro';
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', 'light');
  }
} catch {
  // armazenamento bloqueado (janela privada, política do navegador): fica o escuro
}
