// ui-login-v2 — Arte animada da apresentação do login (protótipo aprovado pelo Bruno, 13/11/2026). SVG inline, decorativo
// (aria-hidden), atrás do texto. Só CSS/SVG: as animações ficam no base.css (classes pf-arte-*), usam apenas transform,
// opacity e stroke-dashoffset e param com prefers-reduced-motion. Duas camadas com o mesmo viewBox: a de baixo é parada
// (fitas desfocadas, linhas finas, órbita) e o navegador a desenha uma vez; a de cima tem só o que se move, para o filtro
// de desfoque das fitas não ser refeito a cada quadro (a de cima tem camada de composição própria, will-change no CSS).
// O conteúdo é fixo (nenhum dado): o DOMParser monta o SVG sem
// innerHTML e sem atributo style (a CSP da casa não aceita estilo inline).

const STATIC = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 900" preserveAspectRatio="xMaxYMax slice" class="pf-arte pf-arte--fundo" aria-hidden="true" focusable="false">
<defs>
<filter id="pf-arte-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="10"/></filter>
<linearGradient id="pf-arte-fita" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5CCFB2" stop-opacity="0"/><stop offset=".45" stop-color="#5CCFB2" stop-opacity=".55"/><stop offset="1" stop-color="#5CCFB2" stop-opacity=".25"/></linearGradient>
</defs>
<path d="M-40 790 C 170 700, 320 860, 520 750 S 760 540, 860 580 S 1180 640, 1500 560" fill="none" stroke="url(#pf-arte-fita)" stroke-width="46" opacity=".35" filter="url(#pf-arte-blur)"/>
<path d="M-40 850 C 200 790, 360 900, 560 800 S 790 620, 860 640 S 1200 700, 1500 640" fill="none" stroke="url(#pf-arte-fita)" stroke-width="30" opacity=".28" filter="url(#pf-arte-blur)"/>
<path d="M560 -40 C 470 70, 500 190, 640 220 S 850 150, 880 40 S 940 -40, 980 -80" fill="none" stroke="url(#pf-arte-fita)" stroke-width="40" opacity=".3" filter="url(#pf-arte-blur)"/>
<path d="M-40 790 C 170 700, 320 860, 520 750 S 760 540, 860 580 S 1180 640, 1500 560" fill="none" stroke="#5CCFB2" stroke-width="1.6" opacity=".7"/>
<path d="M-40 850 C 200 790, 360 900, 560 800 S 790 620, 860 640 S 1200 700, 1500 640" fill="none" stroke="#5CCFB2" stroke-width="1.2" opacity=".5"/>
<path d="M300 940 C 480 880, 640 760, 860 500 S 1160 300, 1500 220" fill="none" stroke="#5CCFB2" stroke-width="1.2" opacity=".45"/>
<path d="M560 -40 C 470 70, 500 190, 640 220 S 850 150, 880 40 S 940 -40, 980 -80" fill="none" stroke="#5CCFB2" stroke-width="1.4" opacity=".6"/>
<ellipse class="pf-arte-orbita" cx="610" cy="440" rx="215" ry="118" transform="rotate(-14 610 440)" fill="none" stroke="#5CCFB2" stroke-width="1.2" opacity=".45"/>
<circle cx="760" cy="840" r="26" fill="#F26A3E" opacity=".18" filter="url(#pf-arte-blur)"/>
<circle cx="120" cy="760" r="14" fill="#F26A3E" opacity=".22" filter="url(#pf-arte-blur)"/>
</svg>`;

const MOVING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 900" preserveAspectRatio="xMaxYMax slice" class="pf-arte pf-arte--movimento" aria-hidden="true" focusable="false">
<defs>
<filter id="pf-arte-brilho" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<linearGradient id="pf-arte-cartao" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5CCFB2" stop-opacity=".22"/><stop offset="1" stop-color="#5CCFB2" stop-opacity=".06"/></linearGradient>
</defs>
<path class="pf-arte-pontos" d="M260 920 C 460 860, 640 780, 860 700 S 1180 620, 1500 600" fill="none" stroke="#5CCFB2" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="0.1 10" opacity=".45"/>
<path class="pf-arte-pontos" d="M330 930 C 520 880, 680 820, 860 760 S 1180 700, 1500 690" fill="none" stroke="#5CCFB2" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="0.1 12" opacity=".3"/>
<path class="pf-arte-pontos" d="M420 40 C 520 120, 600 170, 760 120" fill="none" stroke="#F26A3E" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.1 11" opacity=".45"/>
<path class="pf-arte-luz" pathLength="1000" d="M-40 790 C 170 700, 320 860, 520 750 S 760 540, 860 580" fill="none" stroke="#FF8A55" stroke-width="3" stroke-linecap="round" filter="url(#pf-arte-brilho)"/>
<path class="pf-arte-luz pf-arte-luz--2" pathLength="1000" d="M-40 850 C 200 790, 360 900, 560 800 S 790 620, 860 640" fill="none" stroke="#F26A3E" stroke-width="2.4" stroke-linecap="round" filter="url(#pf-arte-brilho)"/>
<path class="pf-arte-luz pf-arte-luz--3" pathLength="1000" d="M300 940 C 480 880, 640 760, 860 500" fill="none" stroke="#FF8A55" stroke-width="2.4" stroke-linecap="round" filter="url(#pf-arte-brilho)"/>
<path class="pf-arte-luz pf-arte-luz--4" pathLength="1000" d="M560 -40 C 470 70, 500 190, 640 220 S 850 150, 880 40" fill="none" stroke="#5CCFB2" stroke-width="2.6" stroke-linecap="round" filter="url(#pf-arte-brilho)"/>
<g class="pf-arte-orbita">
<ellipse class="pf-arte-luz pf-arte-luz--5" pathLength="1000" cx="610" cy="440" rx="215" ry="118" transform="rotate(-14 610 440)" fill="none" stroke="#FF8A55" stroke-width="2.6" stroke-linecap="round" filter="url(#pf-arte-brilho)"/>
<ellipse class="pf-arte-luz pf-arte-luz--6" pathLength="1000" cx="610" cy="440" rx="215" ry="118" transform="rotate(-14 610 440)" fill="none" stroke="#5CCFB2" stroke-width="2.4" stroke-linecap="round" filter="url(#pf-arte-brilho)"/>
</g>
<g class="pf-arte-cartoes">
<g class="pf-arte-flutua">
<rect x="548" y="380" width="128" height="116" rx="22" fill="url(#pf-arte-cartao)" stroke="#5CCFB2" stroke-opacity=".55" stroke-width="1.2"/>
<path d="M584 476 A28 28 0 0 1 640 476" fill="none" stroke="#F26A3E" stroke-width="5" stroke-linecap="round" filter="url(#pf-arte-brilho)"/>
<circle cx="612" cy="420" r="11" fill="none" stroke="#7ee2c8" stroke-width="3.2"/>
<circle cx="584" cy="430" r="8" fill="none" stroke="#7ee2c8" stroke-width="3"/>
<circle cx="640" cy="430" r="8" fill="none" stroke="#7ee2c8" stroke-width="3"/>
<path d="M566 468 A18 18 0 0 1 590 450 M658 468 A18 18 0 0 0 634 450" fill="none" stroke="#7ee2c8" stroke-width="3" stroke-linecap="round"/>
</g>
<g class="pf-arte-flutua pf-arte-flutua--2"><rect x="420" y="352" width="64" height="62" rx="14" fill="url(#pf-arte-cartao)" stroke="#5CCFB2" stroke-opacity=".5"/>
<g fill="none" stroke="#7ee2c8" stroke-width="2.2" stroke-linecap="round"><circle cx="447" cy="374" r="7"/><path d="M434 400 A13 13 0 0 1 460 400"/><path d="M468 386v10M463 391h10"/></g></g>
<g class="pf-arte-flutua pf-arte-flutua--3"><rect x="505" y="262" width="64" height="62" rx="14" fill="url(#pf-arte-cartao)" stroke="#5CCFB2" stroke-opacity=".5"/>
<g fill="none" stroke="#7ee2c8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="524" y="276" width="26" height="34" rx="3"/><path d="M531 274h12v6h-12z"/><path d="M530 294l5 5 9-9"/></g></g>
<g class="pf-arte-flutua pf-arte-flutua--4"><rect x="690" y="208" width="64" height="62" rx="14" fill="url(#pf-arte-cartao)" stroke="#5CCFB2" stroke-opacity=".5"/>
<g fill="none" stroke="#7ee2c8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M706 231h32l-7-7M738 247h-32l7 7"/></g></g>
<g class="pf-arte-flutua pf-arte-flutua--2"><rect x="738" y="420" width="64" height="62" rx="14" fill="url(#pf-arte-cartao)" stroke="#5CCFB2" stroke-opacity=".5"/>
<g fill="none" stroke="#7ee2c8" stroke-width="2.2" stroke-linejoin="round"><rect x="763" y="432" width="14" height="10" rx="2"/><rect x="748" y="460" width="12" height="10" rx="2"/><rect x="764" y="460" width="12" height="10" rx="2"/><rect x="780" y="460" width="12" height="10" rx="2"/><path d="M770 442v9M754 460v-9h32v9"/></g></g>
<g class="pf-arte-flutua pf-arte-flutua--3"><rect x="448" y="512" width="64" height="62" rx="14" fill="url(#pf-arte-cartao)" stroke="#5CCFB2" stroke-opacity=".5"/>
<g fill="none" stroke="#7ee2c8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="464" y="528" width="32" height="30" rx="4"/><path d="M464 537h32M472 524v8M488 524v8"/><path d="M471 545h2M479 545h2M487 545h2M471 551h2M479 551h2"/></g></g>
<g class="pf-arte-flutua"><rect x="612" y="552" width="64" height="62" rx="14" fill="url(#pf-arte-cartao)" stroke="#5CCFB2" stroke-opacity=".5"/>
<g fill="none" stroke="#7ee2c8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M632 566h18l8 8v26h-26z"/><path d="M637 580h14M637 587h10"/><path d="M650 596l4 4 8-8" stroke="#F26A3E"/></g></g>
</g>
<circle class="pf-arte-pulso" cx="402" cy="458" r="3.5" fill="#FF8A55" filter="url(#pf-arte-brilho)"/>
<circle class="pf-arte-pulso pf-arte-pulso--2" cx="808" cy="350" r="3" fill="#FF8A55" filter="url(#pf-arte-brilho)"/>
<circle class="pf-arte-pulso pf-arte-pulso--3" cx="560" cy="536" r="2.6" fill="#5CCFB2" filter="url(#pf-arte-brilho)"/>
</svg>`;

const parse = (markup) => document.importNode(new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement, true);

/**
 * Brilho das luzes que correm, mais leve: no lugar do filtro de desfoque (refeito a cada quadro, o que mais pesava na CPU),
 * duas cópias mais largas e translúcidas do traço, animadas junto (mesmas classes). Medido no Edge (13/11): o mesmo visual
 * de brilho com cerca de um terço da CPU.
 */
function lightHalos(svg) {
  for (const light of svg.querySelectorAll('.pf-arte-luz')) {
    light.removeAttribute('filter');
    const width = Number(light.getAttribute('stroke-width'));
    for (const [scale, opacity] of [
      [4.5, '0.12'],
      [2.4, '0.3'],
    ]) {
      const halo = light.cloneNode(false);
      halo.setAttribute('stroke-width', String(width * scale));
      halo.setAttribute('stroke-opacity', opacity);
      halo.classList.add('pf-arte-halo');
      light.before(halo);
    }
  }
  return svg;
}

/**
 * Aba escondida (outra aba à frente, janela minimizada): a arte pausa (animation-play-state, pelo CSS da classe) e
 * retoma onde estava ao voltar. Com a aba visível, roda sem parar (sem pausa por inatividade). Um ouvinte só, para a
 * arte que estiver na tela.
 */
const PAUSED = 'pf-arte-camadas--pausada';
const syncVisibility = () => {
  for (const art of document.querySelectorAll('.pf-arte-camadas')) art.classList.toggle(PAUSED, document.visibilityState === 'hidden');
};
let listening = false;

/** As duas camadas da arte, dentro de um contêiner decorativo. */
export function loginArt() {
  const holder = document.createElement('div');
  holder.className = 'pf-arte-camadas';
  holder.setAttribute('aria-hidden', 'true');
  holder.classList.toggle(PAUSED, document.visibilityState === 'hidden');
  holder.append(parse(STATIC), lightHalos(parse(MOVING)));
  if (!listening) {
    document.addEventListener('visibilitychange', syncVisibility);
    listening = true;
  }
  return holder;
}
