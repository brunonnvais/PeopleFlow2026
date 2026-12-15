// NSI-237 (ambiente dos pilotos, 15/12/2026): conferências estáticas dos arquivos do CT101 que não dependem de container.
// O teste que RODA os scripts (backup, instalar, listar, sudoers e pilotos-primeira-vez) é o
// deploy/servidor/testes/testar-scripts-servidor.sh, num container descartável (ver o cabeçalho dele).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (arquivo) => readFileSync(new URL(`../../deploy/servidor/${arquivo}`, import.meta.url), 'utf8');
const regras = (texto) =>
  texto
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha.startsWith('deploy ALL='));

test('sudoers: o journalctl é só das duas unidades do PeopleFlow, sem curinga e sem paginador', () => {
  const journal = regras(ler('sudoers-deploy')).filter((linha) => linha.includes('journalctl'));
  assert.ok(journal.length >= 4);
  for (const linha of journal) {
    assert.match(linha, /NOPASSWD: \/usr\/bin\/journalctl -u (peopleflow|peopleflow-pilotos) (-n \d+|--since today) --no-pager$/);
    assert.ok(!linha.includes('*'), linha);
  }

  for (const unidade of ['peopleflow', 'peopleflow-pilotos']) {
    assert.ok(
      journal.some((linha) => linha.includes(`-u ${unidade} -n 200 --no-pager`)),
      unidade,
    );
  }
});

test('sudoers: a instância dos pilotos tem os mesmos comandos fechados da homologação', () => {
  const lista = regras(ler('sudoers-deploy'));
  for (const acao of ['start', 'stop', 'restart', 'status', 'is-active']) {
    assert.ok(lista.includes(`deploy ALL=(root) NOPASSWD: /usr/bin/systemctl ${acao} peopleflow-pilotos`), acao);
  }

  assert.ok(lista.includes('deploy ALL=(root) NOPASSWD: /opt/peopleflow/conferir-banco.sh pf_homolog_pilotos'));
  assert.ok(lista.includes('deploy ALL=(root) NOPASSWD: /usr/bin/cat /opt/peopleflow-pilotos/VERSAO'));
  // Nada do .env nem do criar-banco/restaurar carregar por sudo sem senha.
  assert.ok(!lista.some((linha) => /\.env|criar-banco|restaurar\.sh carregar|pilotos-primeira-vez/.test(linha)));
});

test('unidade dos pilotos: usuário, pasta e .env próprios', () => {
  const unidade = ler('peopleflow-pilotos.service');
  assert.match(unidade, /^User=peopleflow-pilotos$/m);
  assert.match(unidade, /^WorkingDirectory=\/opt\/peopleflow-pilotos\/app$/m);
  assert.match(unidade, /^ExecStart=\/usr\/bin\/node --env-file=\/opt\/peopleflow-pilotos\/\.env /m);
  assert.doesNotMatch(unidade, /\/opt\/peopleflow\/\.env|^User=peopleflow$/m);
});

test('pilotos-primeira-vez: recusa TODA chave de dado real que o .env da homologação leva', () => {
  const script = ler('pilotos-primeira-vez.sh');
  const proibidas = script.match(/for proibida in ([^;]+);/)[1].split(/\s+/);
  // As chaves de dado real que o gerar-env-servidor.ps1 escreve no .env da homologação.
  const reais = [
    'PF_VERTICE_URL',
    'PF_VERTICE_CHAVE',
    'PF_COST_KEY',
    'PF_SCRAMBLE_KEY',
    'PF_EMBARALHAR_DADO_REAL',
    'PF_MASCARAR_SALARIO',
    'PF_P2P_TOKEN',
    'PF_P2P_SOURCE',
  ];
  const geradas = [...ler('gerar-env-servidor.ps1').matchAll(/'?"?(PF_[A-Z0-9_]+)=/g)].map((m) => m[1]);
  for (const chave of reais) {
    assert.ok(geradas.includes(chave), `o gerador não escreve mais ${chave}: revise a lista`);
    assert.ok(proibidas.includes(chave), `${chave} não é recusada no .env dos pilotos`);
  }

  assert.match(script, /^ORIGEM=https:\/\/peopleflow-teste\.serbom\.com\.br$/m);
  assert.match(script, /^PORTA=5091$/m);
  assert.match(script, /^BANCO=pf_homolog_pilotos$/m);
});

test('cópias: o servidor e o computador do Bruno aceitam o mesmo padrão de nome (dois bancos)', () => {
  const servidor = ler('listar-backups.sh').match(/^PADRAO='([^']+)'$/m)[1];
  const local = ler('baixar-backups.ps1').match(/-notmatch '([^']+)'/)[1];
  assert.equal(servidor, local);
  const padrao = new RegExp(servidor);
  assert.ok(padrao.test('pf_homolog-20261215-160430-antes-1.3.0.sql.gz.enc'));
  assert.ok(padrao.test('pf_homolog_pilotos-20261216-023000.sql.gz.enc.hmac'));
  assert.ok(!padrao.test('pf_outro-20261216-023000.sql.gz.enc'));
  assert.ok(!padrao.test('../segredos/backup_key'));
});
