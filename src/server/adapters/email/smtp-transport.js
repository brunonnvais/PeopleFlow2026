// ADAPTADOR 1.1-A7 (D53) — envio pelo SMTP do TI (nodemailer). O núcleo só conhece a porta "transporte"; a configuração vem
// das variáveis de ambiente (config.js). Texto simples. Nunca registra o conteúdo nem a senha do usuário técnico.
import { isIP } from 'node:net';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import SMTPConnection from 'nodemailer/lib/smtp-connection';
import { isSafeRecipient } from '../../core/email/mailbox.js';

const TIMEOUTS = Object.freeze({ connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });

/**
 * @param {{ host: string, port: number, security: 'tls'|'starttls'|'none', user: string|null, password: string|null,
 *           certSha256?: string|null, tlsLegacy?: boolean, replyTo?: string|null }} smtp
 * @returns {{ send(message: { from: string, to: string, subject: string, text: string }): Promise<void>, close(): void }}
 */
export function createSmtpTransport(smtp) {
  const pinned = Boolean(smtp.certSha256);
  const transporter = pinned
    ? null
    : nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.security === 'tls', // conexão já cifrada (465)
        requireTLS: smtp.security === 'starttls', // obriga o STARTTLS (587); sem ele, não envia
        ignoreTLS: smtp.security === 'none', // só o servidor fictício local (recusado na homologação e em produção)
        ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
        ...TIMEOUTS,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
  return Object.freeze({
    async send({ from, to, subject, text }) {
      // E-SEC-1: última barreira antes do leitor de endereços do nodemailer (GHSA-8c8m-p3m8-cjg8 e afins)
      if (!isSafeRecipient(to)) throw Object.assign(new Error('destinatário recusado'), { code: 'EDESTINATARIO' });
      const mail = {
        from,
        to,
        subject,
        text,
        ...(smtp.replyTo ? { replyTo: smtp.replyTo } : {}),
        // NSI-364: e-mail automático (RFC 3834) — respostas automáticas ("fora do escritório") não voltam para a caixa "não responda"
        headers: { 'Auto-Submitted': 'auto-generated' },
      };
      if (!pinned) {
        await transporter.sendMail(mail);
        return;
      }

      const compiled = new MailComposer({ ...mail, disableFileAccess: true, disableUrlAccess: true }).compile();
      const envelope = compiled.getEnvelope();
      const raw = await compiled.build();
      await sendWithPinnedCertificate(smtp, raw, { from: envelope.from || '', to: envelope.to });
    },
    close() {
      transporter?.close();
    },
  });
}

/** Erro com o código do servidor (o entregador registra o código, nunca o texto nem a senha). */
function failure(error, fallbackCode) {
  const code = error?.code || fallbackCode;
  return Object.assign(new Error(code), { code, ...(error?.responseCode ? { responseCode: error.responseCode } : {}) });
}

/**
 * Como o Cadence (D-307): a conexão é montada à mão, e não pelo createTransport, porque é a única forma de conferir o
 * certificado ENTRE cifrar a conexão (STARTTLS) e mandar a senha. Com certificado vencido o Node nem chama
 * checkServerIdentity, e rejectUnauthorized: false sozinho deixaria qualquer um no caminho levar a senha da conta.
 */
function sendWithPinnedCertificate(smtp, raw, envelope) {
  const connection = new SMTPConnection({
    host: smtp.host,
    port: smtp.port,
    secure: false,
    requireTLS: true,
    ...TIMEOUTS,
    logger: false,
    tls: {
      ...(isIP(smtp.host) ? {} : { servername: smtp.host }),
      minVersion: 'TLSv1.2',
      rejectUnauthorized: false, // a conferência é a da impressão digital, abaixo, antes do login
      ...(smtp.tlsLegacy ? { ciphers: 'DEFAULT:@SECLEVEL=1' } : {}),
    },
  });
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (error) => {
      if (finished) return;
      finished = true;
      try {
        if (error) connection.close();
        else connection.quit();
      } catch {
        // conexão já fechada
      }
      if (error) reject(error);
      else resolve();
    };
    connection.on('error', (error) => finish(failure(error, 'ECONNECTION')));
    connection.connect(() => {
      const socket = connection._socket;
      if (!connection.secure || !socket || typeof socket.getPeerCertificate !== 'function') {
        finish(failure(null, 'ESTARTTLS')); // o servidor não cifrou: a senha não sai
        return;
      }
      const fingerprint = (socket.getPeerCertificate().fingerprint256 ?? '').replace(/:/g, '').toUpperCase();
      if (fingerprint !== smtp.certSha256) {
        finish(failure(null, 'ECERTFIXO')); // certificado diferente do fixado: a senha não sai
        return;
      }
      const deliver = () => connection.send(envelope, raw, (error) => finish(error ? failure(error, 'EENVELOPE') : null));
      if (!smtp.user) {
        deliver();
        return;
      }
      connection.login({ user: smtp.user, pass: smtp.password ?? '' }, (error) => (error ? finish(failure(error, 'EAUTH')) : deliver()));
    });
  });
}
