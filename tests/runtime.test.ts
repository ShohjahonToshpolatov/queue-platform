import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { validateAppConfig } from '../src/config/env';
import { asPgPool, InMemoryPool } from './helpers/inMemoryPool';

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

  it('reports liveness and database readiness', async () => {
    const mockPool = new InMemoryPool();
    const app = createApp({ dbPool: asPgPool(mockPool), enableRateLimit: false });

    const live = await request(app).get('/health/live');
    expect(live.status).toBe(200);
    expect(live.body.status).toBe('ok');

    const ready = await request(app).get('/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.database).toBe('connected');
  });
});
