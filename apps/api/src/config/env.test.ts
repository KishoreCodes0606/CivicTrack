import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

describe('parseEnv', () => {
  it('applies defaults', () => {
    const env = parseEnv({ MONGODB_URI: 'mongodb://localhost/civictrack' });
    expect(env.PORT).toBe(5000);
    expect(env.CLIENT_ORIGIN).toBe('http://localhost:5173');
  });

  it('names the missing variable', () => {
    expect(() => parseEnv({})).toThrow(/MONGODB_URI/);
  });

  it('never prints the rejected value', () => {
    let message = '';
    try { parseEnv({ MONGODB_URI: 'postgres://user:s3cret@host/db' }); } catch (e) { message = (e as Error).message; }
    expect(message).toMatch(/MONGODB_URI/);
    expect(message).not.toContain('s3cret');
  });

  it('requires a mail server in production, with a sender and a matching password', () => {
    const base = { MONGODB_URI: 'mongodb://localhost/civictrack' };
    const cloud = { CLOUDINARY_URL: 'cloudinary://k:s@name' };
    expect(() => parseEnv({ ...base, ...cloud, NODE_ENV: 'production' })).toThrow(/SMTP_HOST/);
    expect(() => parseEnv({ ...base, SMTP_HOST: 'smtp.example.test' })).toThrow(/MAIL_FROM/);
    expect(() => parseEnv({ ...base, SMTP_USER: 'me' })).toThrow(/SMTP_PASS/);
    expect(parseEnv({ ...base, ...cloud, NODE_ENV: 'production', SMTP_HOST: 'smtp.example.test', MAIL_FROM: 'a@example.test' }).SMTP_PORT).toBe(587);
  });

  it('requires file storage in production and checks its form', () => {
    const base = { MONGODB_URI: 'mongodb://localhost/civictrack' };
    expect(() => parseEnv({ ...base, NODE_ENV: 'production' })).toThrow(/CLOUDINARY_URL/);
    expect(() => parseEnv({ ...base, CLOUDINARY_URL: 'https://example.test' })).toThrow(/CLOUDINARY_URL/);
  });
});
