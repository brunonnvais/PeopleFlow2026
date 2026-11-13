/* global process -- módulo Node avulso (.mjs) da imagem do pacote do TI */
// 1.2.2 (revisão de 07/11, item 2.7; decisão do Bruno, 13/11) — O que o proxy HTTPS faz com o certificado:
// - certificado emitido por uma autoridade (a CA interna do domínio, por exemplo): sobe normalmente, sem aviso;
// - autoassinado na HOMOLOGAÇÃO (o gerado pelo proxy ou um que o TI pôs na pasta): sobe e avisa o app, que mostra a faixa
//   "Conexão com certificado de teste. Use só na rede interna." (não bloqueia);
// - autoassinado em PRODUÇÃO: o proxy RECUSA subir, com a mensagem do que fazer.
// [DECISÃO TÉCNICA DE SEGURANÇA] "Autoassinado" = o emissor é o próprio certificado (assunto = emissor e a assinatura confere
// com a própria chave pública).
import { X509Certificate } from 'node:crypto';

/** Cabeçalho que o proxy grava (sempre: o valor que vier do navegador é descartado) para o app saber do certificado. */
export const CERTIFICATE_HEADER = 'x-pf-certificado';

export const PRODUCTION_REFUSAL = [
  'O PeopleFlow NÃO subiu: em produção, o HTTPS não aceita certificado autoassinado.',
  'O que fazer: peça à T.I. um certificado emitido pela CA interna do domínio para o endereço do PeopleFlow (PF_ENDERECO),',
  'grave cert.pem (com a cadeia: o certificado do servidor e, em seguida, o da CA intermediária, se houver) e key.pem na pasta',
  '"certificado" do pacote e suba de novo. Passo a passo: roteiro de subida, seção 7-A.',
].join(' ');

/** @param {string|Buffer} pem certificado em PEM (o primeiro da cadeia é o do servidor) */
export function isSelfSigned(pem) {
  const certificate = new X509Certificate(pem);
  return certificate.subject === certificate.issuer && certificate.checkIssued(certificate) && certificate.verify(certificate.publicKey);
}

/**
 * @param {{ environment: string|undefined, selfSigned: boolean }} input
 * @returns {{ start: boolean, warning: boolean, message: string|null }}
 */
export function certificatePolicy({ environment, selfSigned }) {
  if (!selfSigned) return { start: true, warning: false, message: null };
  if (environment === 'production') return { start: false, warning: false, message: PRODUCTION_REFUSAL };
  return {
    start: true,
    warning: true,
    message: 'Certificado autoassinado: a tela mostra a faixa "Conexão com certificado de teste. Use só na rede interna."',
  };
}

/** Ambiente do proxy: o mesmo PF_ENV do app (o compose passa aos dois). */
export const proxyEnvironment = () => process.env.PF_ENV;
