// b7 — Catálogo do registro LGPD (v2.4: D56, P4, C9). O que o sistema trata, por tipo de dado; a BASE LEGAL é escolhida
// pelo encarregado entre os incisos do art. 7º (P-106) — nada vem preenchido. Textos de dados e finalidade vêm das
// funcionalidades da v2.4 citadas em cada item.

/** Incisos do art. 7º da Lei 13.709/2018 (hipóteses de tratamento de dados pessoais). */
export const LEGAL_BASES = Object.freeze([
  Object.freeze({ code: 'art7-I', label: 'Consentimento do titular (art. 7º, I)' }),
  Object.freeze({ code: 'art7-II', label: 'Cumprimento de obrigação legal ou regulatória (art. 7º, II)' }),
  Object.freeze({ code: 'art7-III', label: 'Execução de políticas públicas pela administração pública (art. 7º, III)' }),
  Object.freeze({ code: 'art7-IV', label: 'Estudos por órgão de pesquisa (art. 7º, IV)' }),
  Object.freeze({ code: 'art7-V', label: 'Execução de contrato ou procedimentos preliminares (art. 7º, V)' }),
  Object.freeze({ code: 'art7-VI', label: 'Exercício regular de direitos em processo (art. 7º, VI)' }),
  Object.freeze({ code: 'art7-VII', label: 'Proteção da vida ou da incolumidade física (art. 7º, VII)' }),
  Object.freeze({ code: 'art7-VIII', label: 'Tutela da saúde (art. 7º, VIII)' }),
  Object.freeze({ code: 'art7-IX', label: 'Legítimo interesse do controlador ou de terceiro (art. 7º, IX)' }),
  Object.freeze({ code: 'art7-X', label: 'Proteção do crédito (art. 7º, X)' }),
]);

/** Tratamentos registrados (um por tipo de dado). */
export const LGPD_TREATMENTS = Object.freeze([
  Object.freeze({
    key: 'collaborators',
    label: 'Cadastro do colaborador',
    data: 'Nome, CPF, código da empresa, matrícula, admissão, função, vínculo, centro de custo, departamento, turno, unidade, prestadora (PJ e Terceiro; 1.1-F2) e situação.',
    purpose: 'Cadastro central do colaborador (39) e conferência com o eSocial (41).',
    origin: 'v2.4: 39, 41; 6.8 C2',
  }),
  Object.freeze({
    key: 'access',
    label: 'Acesso ao sistema',
    data: 'E-mail corporativo, grupos, senha (só o resumo criptográfico), datas de troca de senha e sessões.',
    purpose: 'Login e permissões por grupo (35; 6.6).',
    origin: 'v2.4: 35; 6.6',
  }),
  Object.freeze({
    key: 'audit',
    label: 'Trilha de auditoria',
    data: 'Quem alterou, aprovou ou viu dado restrito, quando e o quê (valores anteriores e novos, com mascaramento).',
    purpose: 'Dupla checagem e rastreabilidade de toda alteração e de todo acesso a dado restrito (37; D10; D51; P4).',
    origin: 'v2.4: 37; P4; Seção 11',
  }),
  Object.freeze({
    key: 'salary',
    label: 'Remuneração',
    // 1.1-ajustes-visualizacao: o texto depende da configuração do ambiente (salaryDataText); este é o neutro.
    data: 'Salário (S-1200 do eSocial na checagem; salário do colaborador vindo da carga da folha; cargos, salários e faixas a partir da 1.1).',
    purpose:
      'Conferência do cadastro com o eSocial (41) e política salarial (02, 48), com acesso só por "Salário × ver". Custo de pessoal pelo eSocial (AA-18): verbas por matrícula lidas do S-1200 e dos retornos S-5001/S-5003/S-5011, sem guardar o XML; visão individual (tabela por funcionário) só para o DP e a DIRETORIA (AA-18, Diretoria, 12/11/2026; exportar, só o DP; o ADMIN vê só a conferência agregada), com toda abertura e exportação na trilha. Os valores individuais do custo são os reais, gravados cifrados (AES-256-GCM), inclusive na homologação com a máscara do salário ligada: a máscara (AA-17) vale só para o salário do cadastro (P-161, Bruno, 23/11/2026), porque o DP e a Controladoria conferem valores reais.',
    origin: 'v2.4: 41, 02, 48; S1; P4',
  }),
  Object.freeze({
    key: 'initial-load',
    label: 'Carga inicial por IA',
    data: 'Relatórios do Alterdata em PDF convertidos por IA em planilha (os mesmos dados do cadastro e o salário). Nos testes, CPF e salário são embaralhados de forma irreversível na leitura (P-112).',
    purpose: 'Carga inicial dos colaboradores, conferida e aprovada por duas pessoas (40; 6.8).',
    origin: 'v2.4: 6.8 C1, C8, C9',
    // 1.1-F2 (Bruno, 28/10; AA-15): exigido só na carga com esta origem (as demais origens de dado real não usam IA)
    onlyForOrigins: Object.freeze(['alterdata-ai-conversion']),
  }),
  // Onda 3 / O3-3 (AK-6, Bruno 26/11): a leitura de eventos REAIS do P2P só começa com este item confirmado pelo encarregado
  // nesta tela. Exigido só para a origem "api" (o simulador é fictício). Retenção e quem vê: ON3-3 (Tadeu).
  Object.freeze({
    key: 'access-events',
    label: 'Eventos de acesso (P2P)',
    data: 'Matrícula e identificador da pessoa no P2P, unidade, local e ponto de acesso, data e hora, sentido (entrada ou saída) e resultado da passagem. Nunca imagem facial, modelo ou vetor biométrico, nem placa de veículo (P4).',
    purpose:
      'Presença física (06), presentes agora, também para emergências e evacuações (07), e painel do gestor (30). Não substitui o ponto oficial.',
    origin: 'v2.4: 06, 07, 30; P4; D27 (AK-1, AK-6)',
    onlyForOrigins: Object.freeze(['p2p-api']),
  }),
  // NSI-12 (P-151): a leitura de marcações REAIS do RHiD (Control iD) pela API só começa com este item confirmado pelo
  // encarregado nesta tela. Exigido só para a origem "rhid-api" (o simulador é fictício). Base legal e retenção: o encarregado.
  Object.freeze({
    key: 'time-punches',
    label: 'Registro de ponto (RHiD)',
    data: 'CPF e empresa do colaborador, data e hora de cada marcação, número do equipamento (REP) e NSR; justificativas do RHiD (identificador da pessoa no RHiD, tipo, período, situação). Nunca foto, digital ou outro dado biométrico.',
    purpose:
      'Ponto oficial (05): linha do tempo, faltas, atrasos e marcações ímpares, presença × ponto (06) e VA, refeição e VT × presença (08).',
    origin: 'v2.4: 05, 06, 08; D28; P-151',
    onlyForOrigins: Object.freeze(['rhid-api']),
  }),
]);

/**
 * 1.1-ajustes-visualizacao (teste de visualização de 11/11): o item "Remuneração" diz como o salário entra NESTE ambiente,
 * lido da configuração em execução (PF_ENV, PF_EMBARALHAR_DADO_REAL, PF_MASCARAR_SALARIO), e não um texto fixo.
 * @param {{ environment?: string, scrambleRealData?: boolean, maskSalary?: boolean }} [config]
 */
export function salaryDataText({ environment = null, scrambleRealData = true, maskSalary = false } = {}) {
  const base =
    'Salário (S-1200 do eSocial na checagem; salário do colaborador vindo da carga da folha; cargos, salários e faixas a partir da 1.1).';
  if (environment === 'production' || environment === null) return base;
  if (maskSalary) {
    return `${base} Neste ambiente (homologação, PF_MASCARAR_SALARIO=sim, decisão AA-17): todo salário do cadastro (ficha, histórico, pedidos, prévia e conferência das cargas e o salário praticado de Cargos e salários) é mostrado sintético — calculado a partir do CPF (no cargo, do próprio cargo) e da chave do servidor (HMAC), entre R$ 1.500,00 e R$ 15.000,00 —, irreversível e sem relação com o valor do arquivo. A carga com a máscara ligada nunca grava o salário real; o salário gravado antes de a máscara ser ligada (23/11) continua no banco, mas sai sempre mascarado (1.2.8). O custo de pessoal do eSocial não é mascarado: continua com os valores reais, cifrados (P-161). CPF e nome seguem reais (decisão AA-2, PF_EMBARALHAR_DADO_REAL=nao).`;
  }
  if (scrambleRealData === false) {
    return `${base} Neste ambiente (homologação, decisão AA-2, PF_EMBARALHAR_DADO_REAL=nao): o salário entra real, como está no arquivo, e CPF e nome também; a máscara do salário (PF_MASCARAR_SALARIO, decisão AA-17) está desligada.`;
  }
  return `${base} Neste ambiente de teste, CPF e salário são embaralhados de forma irreversível na leitura (P-112).`;
}

/**
 * Configuração do registro. Encarregado, ferramenta de IA e responsável pelo uso vêm da v2.4 ([DEF]). Retenção: as linhas
 * das cargas de colaboradores ficam para sempre (T-10, Tadeu 19/10); o prazo em dias vale só para os relatórios da
 * checagem do eSocial (P-133, assunção).
 */
export const LGPD_SETTINGS_DEFAULTS = Object.freeze({
  officer: 'Antonio Tadeu', // D56: encarregado (representante legal da LGPD)
  aiTool: 'Claude (IA da Anthropic)', // 6.8 C1
  aiResponsible: 'Antonio Tadeu', // 6.8 C9: aprova o uso da IA
  importRetentionDays: 180, // relatórios da checagem eSocial (P-133; 180 dias, decisão do Bruno de 20/10 — 1.1-A8)
});

export const RETENTION_LIMITS = Object.freeze({ min: 1, max: 3650 });
export const MAX_RETENTION_TEXT = 300;
