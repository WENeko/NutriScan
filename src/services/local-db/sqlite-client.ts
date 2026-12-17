import { Capacitor, registerPlugin } from "@capacitor/core";
import { SQL_INIT_STATEMENTS, SQL_MIRROR_STATEMENTS, SCHEMA_VERSION } from "./schema";

export const DB_FILENAME = "nutriscan_local.db";
export interface SqlStatement { sql: string; values?: any[] }
interface NativeSqlitePlugin {
  open(options: { database: string }): Promise<void>;
  execute(options: { database: string; statements: string }): Promise<void>;
  query(options: { database: string; statement: string; values?: any[] }): Promise<{ values: any[] }>;
  run(options: { database: string; statement: string; values?: any[] }): Promise<{ changes?: number; lastId?: number }>;
  batch(options: { database: string; statements: SqlStatement[] }): Promise<void>;
  close(options: { database: string }): Promise<void>;
}
const NativeSQLite = registerPlugin<NativeSqlitePlugin>("CapacitorSQLite");
export interface DatabaseClient {
  execute(sql: string): Promise<void>;
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  run(sql: string, params?: any[]): Promise<{ changes?: number; lastId?: number }>;
  batch(statements: SqlStatement[]): Promise<void>;
}

export class LocalDatabaseClient implements DatabaseClient {
  private initialized?: Promise<void>;
  constructor(private native = NativeSQLite, private isAndroid = () => Capacitor.getPlatform() === "android") {}
  async init(): Promise<void> {
    if (!this.isAndroid()) throw new Error("SQLite local nécessite l'application Android.");
    if (!this.initialized) this.initialized = this.initialize().catch((error) => { this.initialized = undefined; throw error; });
    return this.initialized;
  }
  private async initialize(): Promise<void> {
    await this.native.open({ database: DB_FILENAME });
    const result = await this.native.query({ database: DB_FILENAME, statement: "PRAGMA user_version;" });
    const version = Number(result.values?.[0]?.user_version ?? 0);
    if (version > SCHEMA_VERSION) throw new Error("La base locale provient d'une version plus récente de NutriScan.");
    // Schema and version change commit together, never downgrade or falsely mark a failed migration.
    if (version < SCHEMA_VERSION) await this.native.execute({
      database: DB_FILENAME,
      statements: `${version < 1 ? SQL_INIT_STATEMENTS : ""}\n${SQL_MIRROR_STATEMENTS}\nPRAGMA user_version = ${SCHEMA_VERSION};`,
    });
  }
  async execute(sql: string): Promise<void> {
    await this.init(); await this.native.execute({ database: DB_FILENAME, statements: sql });
  }
  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    await this.init(); const res = await this.native.query({ database: DB_FILENAME, statement: sql, values: params });
    return (res.values ?? []) as T[];
  }
  async run(sql: string, params: any[] = []): Promise<{ changes?: number; lastId?: number }> {
    await this.init(); return this.native.run({ database: DB_FILENAME, statement: sql, values: params });
  }
  async batch(statements: SqlStatement[]): Promise<void> {
    await this.init(); if (statements.length) await this.native.batch({ database: DB_FILENAME, statements });
  }
}

export const localDb = new LocalDatabaseClient();

export async function queryLocalRows<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return localDb.query<T>(sql, params);
}

export async function executeLocalSql(sql: string, params: any[] = []): Promise<void> {
  if (params && params.length > 0) {
    await localDb.run(sql, params);
  } else {
    await localDb.execute(sql);
  }
}
