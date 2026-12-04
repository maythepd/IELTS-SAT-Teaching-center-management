import path from 'node:path';
import type { DbConnectionConfig } from '../types/domain.ts';

export class AppConfig {
  public readonly port: number;
  public readonly appUrl: string;
  public readonly production: boolean;
  public readonly mfa: boolean;
  public readonly dataPath: string;
  public readonly key: string;
  public readonly db: DbConnectionConfig;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.port = Number(env.PORT || 4000);
    this.appUrl = env.APP_URL || 'http://localhost:3000';
    this.production = env.NODE_ENV === 'production';
    this.mfa = env.MFA_REQUIRED !== 'false';
    this.dataPath = path.resolve(env.DATA_DIRECTORY || 'data');
    this.key = env.DATA_KEY_HEX || '';
    this.db = {
      server: env.DB_SERVER || 'localhost',
      port: Number(env.DB_PORT || 1433),
      database: env.DB_NAME || 'TeachingCenter',
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      pool: {
        min: 0,
        max: 10,
        idleTimeoutMillis: 30000
      },
      options: {
        trustedConnection: env.DB_AUTH === 'windows',
        encrypt: env.DB_ENCRYPT !== 'false',
        trustServerCertificate: env.DB_TRUST_SERVER_CERTIFICATE === 'true',
        useUTC: true
      },
      ...(env.DB_AUTH === 'windows'
        ? {
            connectionString: `Driver={ODBC Driver 18 for SQL Server};Server=${env.DB_SERVER || 'localhost'};Database=${env.DB_NAME || 'TeachingCenter'};Trusted_Connection=Yes;Encrypt=${env.DB_ENCRYPT === 'false' ? 'No' : 'Yes'};TrustServerCertificate=${env.DB_TRUST_SERVER_CERTIFICATE === 'true' ? 'Yes' : 'No'};`
          }
        : {})
    };
  }
}

export const config = new AppConfig();
