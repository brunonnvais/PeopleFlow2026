// F41 fase A — Checagem eSocial só na leitura (plano docs/planos/f41-checagem-esocial.md): o DP envia XML (fictícios nesta
// fase) e vê as divergências com o cadastro. Nada é gravado; nenhum valor do S-1200 é lido (P-72). Sem regra de negócio:
// leitura, comparação e permissões são do servidor. A tela confere quantidade, tamanho e UTF-8 só para avisar antes.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson, uploadZips } from '../api.js';
import { realDataNotice } from '../components/real-data-notice.js';

const MAX_FILES = 1000; // 1.1-G
const MAX_TOTAL_BYTES = 20 * 1024 * 1024; // 1.1-G: soma dos arquivos de um envio
// 1.1-G2 (limites aprovados em 30/10; o servidor confere tudo de novo): até 10 .zip do mesmo mês, 100 MB cada, 250 MB no envio
const MAX_ZIPS = 10;
const MAX_ZIP_BYTES = 100 * 1024 * 1024;
const MAX_PACKAGE_BYTES = 250 * 1024 * 1024;
const megabytes = (bytes) => `${(Math.ceil((bytes / 1024 / 1024) * 10) / 10).toLocaleString('pt-BR')} MB`; // como no servidor
/** É .zip pelo nome ou pela assinatura do arquivo ("PK\x03\x04"; revisão: download sem extensão também vale). */
async function isZip(file) {
  if (/\.zip$/i.test(file.name)) return true;
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return head.length === 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
}
const MAX_BYTES = 100 * 1024;
const VIEW_ONLY = 'Enviar XML para checagem exige a permissão "Checagem eSocial — criar". Cada checagem é vista só por quem a enviou.';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const toUpload = () => el('a', { href: '/esocial', 'data-link': '', class: 'pf-back-link' }, ['‹ Fazer outra checagem']);

/** 1.1-E (AA-Q2): a primeira frase diz se o XML do portal (dado real) é aceito agora, pelo registro LGPD. */
function rulesNotice() {
  return realDataNotice('/api/esocial/origens', [
    el('strong', {}, ['Só leitura: ']),
    'nada é gravado no cadastro. ',
    'Eventos S-2200, S-2299 e S-1200 do portal, em UTF-8: os .zip do download de um mês como eles vêm (até 10 .zip, 100 MB cada, 250 MB no envio, numa só checagem; até 10.000 desses eventos) ou XML soltos (até 1.000 de 100 KB, 20 MB no total). Os outros tipos de evento são ignorados sem erro e contados por tipo. ',
    // QA da A14: a regra nova da ligação com a empresa (estabelecimento → raiz → empresa ambígua; S-2299 por CPF + matrícula, P-144).
    'Ligação com o cadastro por CPF + código da empresa ("Empresas do grupo"): o estabelecimento do XML (CNPJ completo ou CAEPF) indica o código; sem estabelecimento, vale a raiz do CNPJ (ou o CPF do empregador); se a raiz tiver mais de um código, aparece "empresa ambígua" e o arquivo não é comparado — no desligamento (S-2299), antes disso o sistema procura o colaborador por CPF + matrícula entre os códigos da raiz (P-144). ',
    'Salário não é comparado na 1.0 (depende de cargos e salários e das faixas, 1.1). A assinatura digital não é verificada (P-29).',
  ]);
}

/** Bytes → base64 (em partes, para não estourar a pilha com arquivos de 100 KB). */
function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }

  return btoa(binary);
}

/** Primeiro problema que a tela já consegue apontar (o servidor confere tudo de novo). */
async function firstProblem(files) {
  if (files.length === 0) return 'Escolha os arquivos XML ou os .zip do portal.';
  // 1.1-G2: os .zip do mês vão juntos, sem XML soltos; mensagens com o limite e o valor encontrado, como no servidor
  const zips = await Promise.all(files.map(isZip));
  if (zips.some(Boolean)) {
    if (!zips.every(Boolean)) return 'Envie só os .zip do portal ou só arquivos XML soltos.';
    if (files.length > MAX_ZIPS) return `O envio tem ${files.length} arquivos .zip; limite ${MAX_ZIPS}.`;
    const position = files.findIndex((file) => file.size > MAX_ZIP_BYTES);
    if (position >= 0) {
      const subject = files.length > 1 ? `O ${position + 1}º .zip` : 'O .zip';
      return `${subject} tem ${megabytes(files[position].size)}; limite ${megabytes(MAX_ZIP_BYTES)}.`;
    }

    const total = files.reduce((sum, file) => sum + file.size, 0);
    return total > MAX_PACKAGE_BYTES ? `O envio tem ${megabytes(total)}; limite ${megabytes(MAX_PACKAGE_BYTES)}.` : null;
  }
  if (files.length > MAX_FILES) return `Envie de 1 a ${MAX_FILES.toLocaleString('pt-BR')} arquivos XML.`;
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES) {
    return 'O envio passa de 20 MB no total (soma dos arquivos XML). Envie menos arquivos de uma vez.';
  }
  for (const file of files) {
    if (file.size > MAX_BYTES) return `O arquivo "${file.name}" passa de 100 KB.`;
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      return `O arquivo "${file.name}" não está em UTF-8. Salve o XML em UTF-8.`;
    }
  }

  return null;
}

// ---------------------------------------------------------------- Enviar
export function esocialUploadPage({ user, navigate }) {
  const title = el('h1', {}, ['Checagem eSocial']);
  if (!can(user, 'esocial:create')) {
    return can(user, 'esocial:view')
      ? [title, stateView('empty', VIEW_ONLY)]
      : [title, stateView('denied', 'Você não tem permissão para a checagem eSocial.')];
  }

  const status = createStatusRegion();
  const input = el('input', {
    id: 'pf-esocial-arquivos',
    name: 'arquivos',
    type: 'file',
    multiple: '',
    accept: '.xml,text/xml,application/xml,.zip,application/zip', // 1.1-G: o .zip do download do portal
    'aria-describedby': 'pf-esocial-arquivos-dica',
  });
  // b9: origem dos arquivos (o XML do portal é dado real: o servidor exige o registro LGPD completo).
  const origin = el('fieldset', { class: 'pf-picker-results', id: 'pf-esocial-origem' }, [
    el('legend', {}, ['Origem dos arquivos']),
    ...[
      ['ficticio', 'XML fictícios de teste'],
      ['portal', 'XML baixados do portal do eSocial (dados reais: exige o registro LGPD completo)'],
    ].map(([value, label], index) => {
      const id = `pf-esocial-origem-${value}`;
      const radio = el('input', { type: 'radio', name: 'origem-esocial', id, value });
      radio.checked = index === 0;
      return el('div', { class: 'pf-picker-option' }, [radio, el('label', { for: id }, [label])]);
    }),
  ]);
  const send = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Checar']);
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('div', { class: 'pf-field' }, [
      el('label', { for: input.id }, ['Arquivos XML ou os .zip do portal']),
      el('p', { id: 'pf-esocial-arquivos-dica', class: 'pf-field-hint' }, [
        'Escolha juntos todos os .zip do mês (ou os XML soltos). Gere os exemplos com "npm run esocial:exemplos" (pasta exemplos-esocial).',
      ]),
      input,
    ]),
    origin,
    el('div', { class: 'pf-form-actions' }, [send]),
  ]);
  // 1.1-G2: progresso do envio dos .zip (até 250 MB); o texto é anunciado de 10 em 10%, para não repetir a cada passo
  const bar = el('progress', { max: '100', value: '0', 'aria-labelledby': 'pf-esocial-progresso-texto' });
  bar.hidden = true;
  // revisão: a região anunciada fica sempre na página (vazia fora do envio): região que nasce escondida pode não ser anunciada
  const barText = el('p', { id: 'pf-esocial-progresso-texto', role: 'status' }, ['']);
  const progress = el('div', { class: 'pf-upload-progress' }, [barText, bar]);
  let announced = -1;
  const showProgress = (fraction) => {
    const percent = Math.min(100, Math.floor(fraction * 100));
    bar.value = percent;
    const step = fraction >= 1 ? 100 : Math.floor(percent / 10) * 10;
    if (step === announced) return;
    announced = step;
    barText.textContent = fraction >= 1 ? 'Enviado. Comparando com o cadastro…' : `Enviando… ${step}%`;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    status.clear();
    const files = [...(input.files ?? [])];
    const problem = await firstProblem(files);
    if (problem) {
      status.error(problem);
      if (files.length === 0) input.focus();
      return;
    }

    send.disabled = true;
    send.textContent = 'Lendo os arquivos…';
    const chosen = origin.querySelector('input:checked')?.value ?? 'ficticio';
    let result;
    if (await isZip(files[0])) {
      // 1.1-G2: os .zip crus, num envio só, com progresso
      announced = -1;
      bar.hidden = false;
      showProgress(0);
      send.textContent = 'Enviando…';
      result = await uploadZips('/api/esocial/checagens/pacote', files, { origin: chosen, onProgress: showProgress });
      bar.hidden = true;
      barText.textContent = '';
    } else {
      const arquivos = await Promise.all(files.map(async (file) => ({ nome: file.name, conteudo: toBase64(await file.arrayBuffer()) })));
      result = await requestJson('POST', '/api/esocial/checagens', { arquivos }, { 'x-origem': chosen });
    }

    const { status: code, body } = result;
    send.disabled = false;
    send.textContent = 'Checar';
    if (code === 200) {
      navigate(`/esocial/${encodeURIComponent(body.id)}`);
      return;
    }

    if (code === 401) {
      window.location.reload();
      return;
    }

    // revisão: 413 sem corpo JSON vem de um proxy na frente do servidor (o limite de tamanho é dele)
    const fallback =
      code === 413
        ? 'O envio passa do tamanho aceito pelo servidor. Envie menos arquivos de uma vez.'
        : 'Não foi possível ler os arquivos.';
    const offline = body.interrompido
      ? 'A conexão caiu durante o envio. Nada foi gravado. Envie de novo.' // 1.1-G2
      : 'Não foi possível conectar ao servidor. Nada foi enviado.';
    status.error(code === 0 ? offline : (body.error ?? fallback));
  });

  return [title, rulesNotice(), status.node, form, progress];
}

// ---------------------------------------------------------------- Resultado
export function esocialResultPage(id, { user }) {
  const title = el('h1', {}, ['Resultado da checagem eSocial']);
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando a checagem…')]);
  if (!can(user, 'esocial:view')) {
    body.replaceChildren(stateView('denied', 'Você não tem permissão para ver esta checagem.'));
    return [title, body];
  }

  async function load() {
    const { status, body: data } = await requestJson('GET', `/api/esocial/checagens/${encodeURIComponent(id)}`);
    if (status !== 200) {
      const message =
        status === 404
          ? 'Checagem não encontrada. Só quem enviou os arquivos vê a checagem.'
          : status === 403
            ? 'Você não tem permissão para ver esta checagem.'
            : (data?.error ?? 'Não foi possível carregar a checagem. Verifique a conexão e tente novamente.');
      body.replaceChildren(stateView(status === 404 ? 'notFound' : status === 403 ? 'denied' : 'error', message, [toUpload()]));
      return;
    }

    const totals = data.totais;
    const summary = el('dl', { class: 'pf-details' });
    for (const [label, value] of [
      ['Arquivos', data.arquivo],
      ['Origem', data.origem ?? '—'],
      // 1.1-G2 (P-147): mês predominante dos S-1200 dos .zip
      ...(data.competencia ? [['Competência dos S-1200', `${data.competencia.slice(5, 7)}/${data.competencia.slice(0, 4)}`]] : []),
      ['Arquivos enviados', totals.arquivos],
      ['S-2200 lidos', totals.eventos.s2200],
      ['S-2299 lidos', totals.eventos.s2299],
      ['S-1200 lidos', totals.eventos.s1200],
      ['Divergências', totals.divergencias],
      ['Avisos', totals.avisos],
      ['Arquivos recusados', totals.recusados],
    ]) {
      summary.append(el('dt', {}, [label]), el('dd', {}, [String(value)])); // sempre texto (nome do arquivo)
    }

    // 1.1-G: outros tipos de evento (e, no .zip, arquivos que não são XML), ignorados sem erro
    // ordem fixa na tela (o banco guarda o JSON com as chaves em outra ordem): códigos S-xxxx primeiro, "não XML" no fim
    const ignored = Object.entries(totals.ignorados ?? {}).sort(
      ([a], [b]) => Number(!a.startsWith('S-')) - Number(!b.startsWith('S-')) || a.localeCompare(b, 'pt-BR'),
    );
    const ignoredTotal = ignored.reduce((sum, [, count]) => sum + count, 0);
    summary.append(
      el('dt', {}, ['Arquivos ignorados (outros tipos)']),
      el('dd', {}, [
        ignoredTotal === 0
          ? '0'
          : `${ignoredTotal.toLocaleString('pt-BR')} — ${ignored.map(([type, count]) => `${type}: ${count.toLocaleString('pt-BR')}`).join('; ')}`,
      ]),
    );

    const pending = el(
      'ul',
      {},
      data.pendencias.map((item) => el('li', {}, [`${item.tema} (${item.pergunta})`])),
    );
    body.replaceChildren(
      el('div', { class: 'pf-detail-actions' }, [toUpload()]),
      summary,
      // 1.1-A5 (P-112): XML real fora de produção — o CPF foi embaralhado com a mesma chave da carga.
      ...(data.embaralhado
        ? [
            el('p', { class: 'pf-d10', role: 'note' }, [
              el('strong', {}, ['Embaralhamento: ']),
              'CPF embaralhado (P-112), com a mesma chave da carga: não é o do arquivo.',
            ]),
          ]
        : []),
      el('div', { class: 'pf-import-commit-off', role: 'note' }, [
        el('strong', {}, ['Só leitura: ']),
        'nada foi gravado no cadastro. Não há "marcar como resolvida" nesta fase.',
      ]),
      el('h2', {}, ['Relatório: divergências, avisos e erros']),
      el('p', { class: 'pf-muted' }, [
        'O relatório mostra a matrícula do cadastro e o tipo da ocorrência; nunca CPF, valores do XML ou valores do S-1200.',
      ]),
      createGrid({
        endpoint: `/api/esocial/checagens/${encodeURIComponent(id)}/relatorio`,
        exportEndpoint: `/api/esocial/checagens/${encodeURIComponent(id)}/relatorio.csv`,
        label: 'ocorrências',
        singular: 'ocorrência',
        gender: 'f',
        emptyText: 'Nenhuma divergência, aviso ou erro.',
      }),
      el('h2', {}, ['Pendências desta fase']),
      pending,
    );
  }

  load();
  return [title, body];
}
