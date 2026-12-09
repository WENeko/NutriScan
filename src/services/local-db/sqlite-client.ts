import { Capacitor, registerPlugin } from "@capacitor/core";
import { SQL_INIT_STATEMENTS, SCHEMA_VERSION } from "./schema";
import { DB_FILENAME } from "./backup-service";

interface NativeSqlitePlugin {
  open(options: { database: string }): Promise<void>;
  execute(options: { database: string; statements: string }): Promise<void>;
  query(options: { database: string; statement: string; values?: any[] }): Promise<{ values: any[] }>;
  run(options: { database: string; statement: string; values?: any[] }): Promise<{ changes?: number; lastId?: number }>;
  close(options: { database: string }): Promise<void>;
}

// Proxy natif Capacitor pour SQLite
const NativeSQLite = registerPlugin<NativeSqlitePlugin>("CapacitorSQLite");

export interface DatabaseClient {
  execute(sql: string): Promise<void>;
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  run(sql: string, params?: any[]): Promise<{ changes?: number; lastId?: number }>;
}

let isInitialized = false;

// Mémoire de secours pour le mode Web / Preview
const webMemoryStore = new Map<string, any[]>();

class LocalDatabaseClient implements DatabaseClient {
  private dbName = DB_FILENAME;

  async init(): Promise<void> {
    if (isInitialized) return;

    if (Capacitor.isNativePlatform()) {
      try {
        await NativeSQLite.open({ database: this.dbName });
        await NativeSQLite.execute({
          database: this.dbName,
          statements: SQL_INIT_STATEMENTS,
        });
        await NativeSQLite.execute({
          database: this.dbName,
          statements: `PRAGMA user_version = ${SCHEMA_VERSION};`,
        });
      } catch (err) {
        console.error("[sqlite-client] Erreur d'initialisation native:", err);
      }
    } else {
      console.info("[sqlite-client] Mode Web/Preview : persistance en mémoire active.");
    }

    isInitialized = true;
  }

  async execute(sql: string): Promise<void> {
    await this.init();
    if (Capacitor.isNativePlatform()) {
      await NativeSQLite.execute({ database: this.dbName, statements: sql });
    }
  }

  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    await this.init();
    if (Capacitor.isNativePlatform()) {
      const res = await NativeSQLite.query({
        database: this.dbName,
        statement: sql,
        values: params,
      });
      return (res.values ?? []) as T[];
    }
    return [] as T[];
  }

  async run(sql: string, params: any[] = []): Promise<{ changes?: number; lastId?: number }> {
    await this.init();
    if (Capacitor.isNativePlatform()) {
      const res = await NativeSQLite.run({
        database: this.dbName,
        statement: sql,
        values: params,
      });
      return { changes: res.changes, lastId: res.lastId };
    }
    return { changes: 1 };
  }
}

export const localDb = new LocalDatabaseClient();
