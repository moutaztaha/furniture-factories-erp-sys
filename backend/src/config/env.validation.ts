type EnvShape = Record<string, string | undefined>;

function requireString(env: EnvShape, key: string) {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalNumber(env: EnvShape, key: string) {
  const raw = env[key];
  if (raw === undefined || raw === null || raw === '') {
    return raw;
  }

  const parsed = Number(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(`Environment variable ${key} must be a number`);
  }

  return raw;
}

export function validateEnv(env: EnvShape) {
  requireString(env, 'DATABASE_URL');
  requireString(env, 'JWT_SECRET');
  optionalNumber(env, 'PORT');

  const nodeEnv = env.NODE_ENV;
  if (nodeEnv && !['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be one of: development, test, production');
  }

  return env;
}
