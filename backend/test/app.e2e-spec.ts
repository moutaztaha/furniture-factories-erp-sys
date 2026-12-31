import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';

describe('App E2E', () => {
  let app: INestApplication;
  let baseUrl: string;

  async function request(path: string, init?: RequestInit) {
    const response = await fetch(`${baseUrl}${path}`, init);
    const text = await response.text();
    let body: any = null;

    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }

    return { status: response.status, body };
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await configureApp(app as any);
    await app.listen(0);

    const address = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('/api/v1/health (GET)', async () => {
    const response = await request('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.services).toEqual(
      expect.objectContaining({
        api: 'up',
        database: 'up',
      }),
    );
  });

  it('/api/v1/auth/me (GET) rejects anonymous requests', async () => {
    const response = await request('/api/v1/auth/me');

    expect(response.status).toBe(401);
  });

  it('/api/v1/auth/login (POST) rejects invalid credentials', async () => {
    const response = await request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nobody@example.com',
        password: 'wrong-password',
      }),
    });

    expect(response.status).toBe(401);
  });
});
