export type Mail = { to: string; subject: string; text: string };
export type Mailer = { send: (mail: Mail) => Promise<void> };

/** Development only: prints the message, including its link, to the server console. */
export const consoleMailer: Mailer = {
  send: async ({ to, subject, text }) => console.log(`\n[mail] To: ${to}\n[mail] ${subject}\n${text}\n`),
};
