#!/usr/bin/env node
// NSI-237 — Carga da massa FICTÍCIA dos pilotos da Onda 2, pela API do próprio sistema (as mesmas prévias e a mesma fila das
// telas). NUNCA grava direto no banco. Sem --enviar, só mostra a PRÉVIA (nada é gravado). Com --enviar, o que a prévia mostrou
// vira PEDIDO na Central; a aprovação é sempre feita por OUTRA pessoa, na tela (D10, D51) — este script nunca aprova nada.
//
// Só na instância dos PILOTOS (dados fictícios): https://peopleflow-teste.serbom.com.br (ou 127.0.0.1/localhost em
// desenvolvimento). Qualquer outro endereço é recusado — em especial a homologação de dado real (5090) e o 8443.
//
// Os dados vêm do kit (scripts/gerar-kit-pilotos-onda2.js), gerado numa pasta temporária a cada execução: 40 pessoas na
// faixa de CPF própria dos pilotos (00007…), empresas FIC-01 e FIC-02. A senha do usuário de APOIO (fictício) vem da variável
// PF_CARGA_SENHA, digitada numa janela separada; nunca é impressa nem gravada.
//
// Uso (NÃO rodar sem o Bruno):
//   read -rs PF_CARGA_SENHA && export PF_CARGA_SENHA      # janela separada; a senha não aparece
//   node scripts/carga-pilotos-onda2.js --endereco https://peopleflow-teste.serbom.com.br --usuario <login de apoio> \
//        --etapa <etapa> [--mes 2026-12] [--pessoa "Pessoa Fictícia 012"] [--enviar]
//
// Etapas (na ordem de docs/homologacao/pilotos-onda2-preparacao.md):
//   colaboradores     03-colaboradores (origem "Dados fictícios"): prévia; --enviar → conferência e aprovação na tela
//   saldos            04-saldos: prévia; --enviar → pedido do DP           (passo 2 do roteiro da Meire, NÃO antes)
//   ponto             05-aej (e 06-aej-com-erro, só prévia: tem de ser recusado); --enviar → pedido do DP (passo 4)
//   pedidos-meire     férias da F-0001 e folga abonada da F-0002: prévia; --enviar → pedidos na Central (depois do passo 2)
//   pedidos-gestores  afastamento médico com o anexo 07 para --pessoa (um da equipe A): prévia; --enviar → pedido
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pilotRequests, writePilotKit } from './gerar-kit-pilotos-onda2.js';

export const STAGES = Object.freeze(['colaboradores', 'saldos', 'ponto', 'pedidos-meire', 'pedidos-gestores']);
const PILOT_HOSTS = Object.freeze(['peopleflow-teste.serbom.com.br']);
const LOCAL_HOSTS = Object.freeze(['127.0.0.1', 'localhost']);
const PILOT_CPF_PREFIX = '00007';

/** Só a instância dos pilotos (HTTPS, sem porta) ou a máquina local. Devolve a origem normalizada ou lança. */
export function pilotOrigin(address) {
  let url;
  try {
    url = new URL(String(address ?? ''));
  } catch {
    throw new Error('Endereço inválido. Use https://peopleflow-teste.serbom.com.br (instância dos pilotos).');
  }

  const local = LOCAL_HOSTS.includes(url.hostname);
  const pilot = PILOT_HOSTS.includes(url.hostname) && url.protocol === 'https:' && url.port === '';
  if (!local && !pilot) {
    throw new Error(
      `Recusado: ${url.host} não é a instância dos pilotos. Esta carga é só de dados fictícios e só vai para https://${PILOT_HOSTS[0]}.`,
    );
  }

  return url.origin;
}

export function parseArgs(argv) {
  const options = { month: '2026-12', send: false };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = () => {
      index += 1;
      if (argv[index] === undefined) throw new Error(`Falta o valor de ${flag}.`);
      return argv[index];
    };

    if (flag === '--endereco') options.origin = pilotOrigin(value());
    else if (flag === '--usuario') options.login = value();
    else if (flag === '--etapa') options.stage = value();
    else if (flag === '--mes') options.month = value();
    else if (flag === '--pessoa') options.person = value();
    else if (flag === '--enviar') options.send = true;
    else throw new Error(`Opção desconhecida: ${flag}`);
  }

  if (!options.origin) throw new Error('Informe --endereco (instância dos pilotos).');
  if (!options.login) throw new Error('Informe --usuario (usuário de apoio fictício).');
  if (!STAGES.includes(options.stage)) throw new Error(`Informe --etapa: ${STAGES.join(', ')}.`);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(options.month)) throw new Error('--mes no formato AAAA-MM.');
  if (options.stage === 'pedidos-gestores' && !/^Pessoa Fictícia \d{3}$/.test(options.person ?? '')) {
    throw new Error('Na etapa pedidos-gestores, informe --pessoa "Pessoa Fictícia NNN" (alguém da equipe A).');
  }

  return options;
}

/** Confere, antes de enviar, que a planilha de saldos só tem CPFs da faixa fictícia dos pilotos. */
export function assertFictitiousBalances(csv) {
  const rows = csv.split(/\r?\n/).slice(1).filter(Boolean);
  const outside = rows.filter((row) => !row.split(';')[0].startsWith(PILOT_CPF_PREFIX));
  if (rows.length === 0 || outside.length > 0) throw new Error('A planilha de saldos tem CPF fora da faixa fictícia: nada é enviado.');
  return rows.length;
}

/** Cliente da API com a sessão do usuário de apoio (cookie em memória). A senha nunca é impressa. */
export function createClient(origin, fetchImpl = fetch) {
  let cookie = '';
  const call = async (method, path, { body, type, headers = {} } = {}) => {
    const response = await fetchImpl(`${origin}${path}`, {
      method,
      headers: { origin, ...(cookie ? { cookie } : {}), ...(type ? { 'content-type': type } : {}), ...headers },
      ...(body === undefined ? {} : { body }),
    });
    const text = await response.text();
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    return { status: response.status, json, headers: response.headers };
  };

  return {
    async login(login, password) {
      const result = await call('POST', '/api/login', { type: 'application/json', body: JSON.stringify({ login, password }) });
      if (result.status < 200 || result.status > 299)
        throw new Error(`Login recusado (${result.status}): ${result.json?.error ?? 'sem detalhe'}`);
      cookie = (result.headers.getSetCookie?.() ?? [])[0]?.split(';')[0] ?? '';
      if (!cookie) throw new Error('Login sem sessão: confira o endereço.');
      const me = await call('GET', '/api/usuarios/me');
      if (me.status === 403 && me.json?.codigo === 'troca-de-senha') throw new Error('Troque a senha provisória pela tela antes.');
      return result.json;
    },
    get: (path) => call('GET', path),
    postJson: (path, value) => call('POST', path, { type: 'application/json', body: JSON.stringify(value) }),
    putJson: (path, value) => call('PUT', path, { type: 'application/json', body: JSON.stringify(value) }),
    upload: (path, type, bytes, headers) => call('POST', path, { type, body: bytes, headers }),
  };
}

const expectStatus = (result, expected, what) => {
  if (!expected.includes(result.status)) {
    throw new Error(`${what}: resposta ${result.status} — ${result.json?.error ?? 'sem detalhe'}`);
  }

  return result.json;
};

const accepted = (result, what) => {
  expectStatus(result, [200, 201, 202], what);
  const number = result.json?.aprovacao ?? result.json?.numero ?? '';
  return `${what}: enviado para aprovação${number ? ` (pedido ${number})` : ''}. Outra pessoa aprova na Central.`;
};

async function absenceOptions(client) {
  const options = expectStatus(await client.get('/api/ausencias/opcoes'), [200], 'Opções de ausência');
  const typeNamed = (name) => {
    const found = options.tipos.find((type) => type.nome.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
    if (!found) throw new Error(`Falta o tipo de ausência "${name}" (cadastre pela tela antes, com aprovação).`);
    return found;
  };

  const personNamed = (name) => {
    const found = options.colaboradores.find((person) => person.nome === name);
    if (!found) throw new Error(`"${name}" não está entre os colaboradores que este usuário alcança.`);
    return found;
  };

  return { typeNamed, personNamed };
}

async function absence(client, log, send, { label, person, type, from, to, attachment }) {
  const body = { colaborador: person.id, tipo: type.id, inicio: from, fim: to, ...(attachment ? { anexo: attachment } : {}) };
  const preview = expectStatus(await client.postJson('/api/ausencias/previa', body), [200], `Prévia de ${label}`);
  const counts = preview.contagem
    ? ` (corridos ${preview.contagem.corridos}, úteis ${preview.contagem.uteis}, feriados ${preview.contagem.feriados})`
    : '';
  log(`Prévia — ${label}: ${person.nome}, ${from} a ${to}; ${preview.dias ?? '?'} dia(s)${counts}.`);
  for (const notice of preview.avisos ?? []) log(`  aviso: ${notice.mensagem}`);
  if (!preview.ok) {
    for (const error of preview.erros ?? []) log(`  erro: ${error.mensagem}`);
    throw new Error(`${label}: a prévia tem erro; nada é enviado.`);
  }

  if (send) log(accepted(await client.postJson('/api/ausencias', body), label));
}

/** Roda uma etapa. Sem send, só prévias (nada é gravado). Devolve as linhas do relatório. */
export async function runStage({ client, stage, month, send = false, person, kitFolder }) {
  const lines = [];
  const log = (line) => lines.push(line);
  const file = (name) => readFileSync(join(kitFolder, name));

  if (stage === 'colaboradores') {
    const name = '03-colaboradores-ficticios.xlsx';
    const preview = expectStatus(
      await client.upload('/api/importacoes/colaboradores/previa', 'application/octet-stream', file(name), {
        'x-origem': 'ficticio',
        'x-nome-arquivo': encodeURIComponent(name),
      }),
      [200],
      'Prévia dos colaboradores',
    );
    log(`Prévia — colaboradores: ${preview.totais.linhas} linhas, ${preview.totais.novas} novas, ${preview.totais.comErro} com erro.`);
    if (preview.totais.comErro > 0) throw new Error('A planilha tem linhas com erro; nada é enviado. Veja o relatório na tela.');
    if (send) log(accepted(await client.postJson(`/api/importacoes/${preview.id}/enviar`, {}), 'Carga de colaboradores'));
  } else if (stage === 'saldos') {
    const name = '04-saldos-ferias-ficticios.csv';
    const bytes = file(name);
    assertFictitiousBalances(bytes.toString('utf8'));
    const preview = expectStatus(await client.upload('/api/saldos-ferias/planilha', 'text/csv', bytes), [200], 'Prévia dos saldos');
    log(`Prévia — saldos: ${preview.totais.linhas} linhas, ${preview.totais.erros ?? 0} com erro.`);
    if ((preview.totais.erros ?? 0) > 0) throw new Error('A planilha de saldos tem erro (colaboradores já carregados?); nada é enviado.');
    if (send) {
      log(
        accepted(
          await client.upload('/api/saldos-ferias/planilha?enviar=1', 'text/csv', bytes, { 'x-nome-arquivo': encodeURIComponent(name) }),
          'Planilha de saldos',
        ),
      );
    }
  } else if (stage === 'ponto') {
    const good = expectStatus(
      await client.upload('/api/ponto/arquivos?origem=ficticio', 'text/plain', file('05-aej-ficticio.txt')),
      [200],
      'Prévia do AEJ',
    );
    log(`Prévia — AEJ ${good.empresa ?? ''}: ${good.totais?.punches ?? 0} marcações; ${(good.erros ?? []).length} erro(s).`);
    const broken = await client.upload('/api/ponto/arquivos?origem=ficticio', 'text/plain', file('06-aej-com-erro.txt'));
    log(`Prévia — AEJ com erro: ${broken.json?.ok === false ? 'recusado, como esperado' : 'NÃO foi recusado (avise o Bruno)'}.`);
    if ((good.erros ?? []).length > 0) throw new Error('O AEJ fictício tem erro; nada é enviado.');
    if (send) {
      log(accepted(await client.upload('/api/ponto/arquivos?origem=ficticio&enviar=1', 'text/plain', file('05-aej-ficticio.txt')), 'AEJ'));
    }
  } else if (stage === 'pedidos-meire') {
    const { typeNamed, personNamed } = await absenceOptions(client);
    const plan = pilotRequests(month);
    await absence(client, log, send, {
      label: 'Férias',
      person: personNamed(plan.vacation.name),
      type: typeNamed('Férias'),
      from: plan.vacation.from,
      to: plan.vacation.to,
    });
    await absence(client, log, send, {
      label: 'Folga abonada',
      person: personNamed(plan.dayOff.name),
      type: typeNamed('Folga abonada'),
      from: plan.dayOff.from,
      to: plan.dayOff.to,
    });
  } else if (stage === 'pedidos-gestores') {
    const { typeNamed, personNamed } = await absenceOptions(client);
    const type = typeNamed('Afastamento médico');
    const target = personNamed(person);
    const plan = pilotRequests(month);
    let attachment;
    if (send) {
      const uploaded = expectStatus(
        await client.upload('/api/ausencias/anexos', 'application/pdf', file('07-anexo-exemplo-ficticio.pdf')),
        [201],
        'Anexo de exemplo',
      );
      attachment = uploaded.id;
    } else {
      log('Prévia — o anexo 07 (PDF de exemplo, sem dado pessoal) só é enviado com --enviar.');
    }

    await absence(client, log, send, {
      label: 'Afastamento médico',
      person: target,
      type,
      from: plan.dayOff.from,
      to: plan.dayOff.to,
      attachment,
    });
  }

  if (!send) log('Nada foi gravado (só prévia). Para enviar, repita com --enviar.');
  return lines;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const password = process.env.PF_CARGA_SENHA;
  if (!password) throw new Error('Defina PF_CARGA_SENHA numa janela separada (read -rs PF_CARGA_SENHA && export PF_CARGA_SENHA).');
  const kitFolder = mkdtempSync(join(tmpdir(), 'pf-carga-pilotos-'));
  try {
    writePilotKit(kitFolder, options.month);
    const client = createClient(options.origin);
    await client.login(options.login, password);
    console.log(`Instância: ${options.origin} · etapa ${options.stage} · mês ${options.month} · ${options.send ? 'ENVIAR' : 'só prévia'}`);
    const lines = await runStage({ client, kitFolder, ...options });
    for (const line of lines) console.log(line);
  } finally {
    rmSync(kitFolder, { recursive: true, force: true }); // só a pasta temporária criada aqui
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(`Erro: ${error.message}`);
    process.exitCode = 1;
  });
}
