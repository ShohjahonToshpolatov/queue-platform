import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { validateAppConfig } from '../src/config/env';

describe('Runtime error behavior', () => {
  it('returns a structured JSON 404 for unknown API routes', async () => {
    const app = createApp({ enableRateLimit: false });

    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'Not found',
      path: '/api/does-not-exist',
    });
  });

  it('rejects unsafe production configuration before startup', () => {
    expect(() =>
      validateAppConfig({
        port: 3000,
        nodeEnv: 'production',
        pgPort: 5432,
        jwtExpiresIn: '24h',
      })
    ).toThrow('JWT_SECRET');
  });
});
