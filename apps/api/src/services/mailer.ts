import nodemailer from 'nodemailer';

export type Mail = { to: string; subject: string; text: string };
export type Mailer = { send: (mail: Mail) => Promise<void> };

/** Used when no mail server is configured: prints the message, including its link, to the server console. */
export const consoleMailer: Mailer = {
  send: async ({ to, subject, text }) => console.log(`\n[mail] To: ${to}\n[mail] ${subject}\n${text}\n`),
};

export type SmtpSettings = { host: string; port: number; user?: string; pass?: string; from: string };

export const smtpMailer = ({ host, port, user, pass, from }: SmtpSettings): Mailer => {
  const local = host === 'localhost' || host === '127.0.0.1';
  // Port 465 is encrypted from the start; others must upgrade before anything is sent, except on this machine.
  const transport = nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: port !== 465 && !local,
    ...(user && { auth: { user, pass } }),
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  return { send: async (mail) => { await transport.sendMail({ from, ...mail }); } };
};
