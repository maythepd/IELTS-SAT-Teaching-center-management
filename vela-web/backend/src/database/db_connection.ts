import { config } from '../config/appConfig.ts';
import type { DbConnectionConfig } from '../types/domain.ts';

// Both drivers use mssql's pool, parameter binding and transaction API.
export const sql = process.env.DB_AUTH === 'windows'
  ? (await import('mssql/msnodesqlv8.js')).default
  : (await import('mssql')).default;

export class DatabaseConnection {
  public readonly sql: any;
  private pending: Promise<any> | undefined;
  private readonly dbConfig: DbConnectionConfig;

  constructor(dbConfig: DbConnectionConfig) {
    this.sql = sql;
    this.dbConfig = dbConfig;
    this.pending = undefined;
  }

  public async pool(): Promise<any> {
    if (!this.pending) {
      const p = new this.sql.ConnectionPool(this.dbConfig);
      p.on('error', (e: any) =>
        console.error(
          JSON.stringify({
            level: 'error',
            code: 'DB_POOL',
            message: e.message
          })
        )
      );
      this.pending = p.connect().catch((e: any) => {
        this.pending = undefined;
        throw e;
      });
    }
    return this.pending;
  }

  public async query(text: string, params: Record<string, any> = {}, tx: any = null): Promise<any[]> {
    const request = tx ? new this.sql.Request(tx) : (await this.pool()).request();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === 'number' && (!Number.isInteger(value) || value > 2147483647 || value < -2147483648)) {
        request.input(key, this.sql.Decimal(18, 4), value);
      } else {
        request.input(key, value === undefined ? null : value);
      }
    }
    // ODBC pooled connections retain SET options after a transaction. Restore the
    // normal isolation for standalone queries; explicit transactions stay SERIALIZABLE.
    const result = await request.query(tx ? text : 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED;\n' + text);
    return result.recordset || [];
  }

  public async transaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
    const tx = new this.sql.Transaction(await this.pool());
    let begun = false;
    try {
      await tx.begin(this.sql.ISOLATION_LEVEL.SERIALIZABLE);
      begun = true;
      const value = await work(tx);
      await tx.commit();
      begun = false;
      return value;
    } catch (error) {
      if (begun) {
        try {
          await tx.rollback();
        } catch (rollbackError: any) {
          console.error(
            JSON.stringify({
              level: 'error',
              code: 'ROLLBACK_FAILED',
              message: rollbackError.message
            })
          );
        }
      }
      throw error;
    }
  }

  public async close(): Promise<void> {
    if (this.pending) await (await this.pending).close();
    this.pending = undefined;
  }
}

export const db = new DatabaseConnection(config.db);

export async function pool() {
  return db.pool();
}

export async function query(text: string, params: Record<string, any> = {}, tx: any = null) {
  return db.query(text, params, tx);
}

export async function transaction<T>(work: (tx: any) => Promise<T>) {
  return db.transaction(work);
}

export async function close() {
  return db.close();
}
