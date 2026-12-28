import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';

const app = createApp({ clientOrigin: 'http://localhost:5173' });

describe('api foundation', () => {
  it('reports health with database state', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok', database: 'disconnected' } });
  });

  it('returns a 404 envelope for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns a 400 envelope for malformed JSON without a stack trace', async () => {
    const res = await request(app).post('/api/v1/health').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' } });
  });

  it('loads every model a lookup can reach, without the seed script', () => {
    expect(mongoose.modelNames()).toEqual(expect.arrayContaining(['AdministrativeArea', 'Category', 'Complaint', 'Department', 'User']));
  });
});
