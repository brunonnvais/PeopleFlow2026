// ADAPTADOR 1.1-A7 (D53) — envio pelo SMTP do TI (nodemailer). O núcleo só conhece a porta "transporte"; a configuração vem
// das variáveis de ambiente (config.js). Texto simples. Nunca registra o conteúdo nem a senha do usuário técnico.
import nodemailer from 'nodemailer';

/**
 * @param {{ host: string, port: number, security: 'tls'|'starttls'|'none', user: string|null, password: string|null }} smtp
 * @returns {{ send(message: { from: string, to: string, subject: string, text: string }): Promise<void>, close(): void }}
 */
export function createSmtpTransport(smtp) {
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.security === 'tls', // conexão já cifrada (465)
    requireTLS: smtp.security === 'starttls', // obriga o STARTTLS (587); sem ele, não envia
    ignoreTLS: smtp.security === 'none', // só o servidor fictício local (recusado na homologação e em produção)
    ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return Object.freeze({
    async send({ from, to, subject, text }) {
      await transporter.sendMail({ from, to, subject, text });
    },
    close() {
      transporter.close();
    },
  });
}
