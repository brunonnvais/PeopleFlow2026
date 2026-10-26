// E-SEC-1 (Bruno, 26/10) — regra única para endereço que vira destinatário de e-mail. Neutraliza, no nosso uso, os avisos do
// leitor de endereços do nodemailer (GHSA-8c8m-p3m8-cjg8, GHSA-m943-m63m-w62w, GHSA-85x2-q946-cp5h): todos dependem de
// parêntese, ponto e vírgula, aspas ou "<>" dentro do endereço; sem esses caracteres (nem espaço nem vírgula, que separam
// endereços), um texto só pode virar um destinatário — ele mesmo. Até 254 caracteres (limite de um endereço, RFC 5321).
export const MAILBOX_MAX_LENGTH = 254;
const FORBIDDEN = /[\s(),;"<>]/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Pode ir no "Para" de um e-mail sem virar outro destinatário (sem espaço, ( ) ; " < > , e até 254 caracteres)? */
export const isSafeRecipient = (value) =>
  typeof value === 'string' && value.length > 0 && value.length <= MAILBOX_MAX_LENGTH && !FORBIDDEN.test(value);

/** E-mail aceito no cadastro: um "@", com domínio, e destinatário seguro. */
export const isMailbox = (value) => isSafeRecipient(value) && EMAIL.test(value);
