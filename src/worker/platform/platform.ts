import { type Config, loadConfig } from "./config/config";
import { createDatabase, type Database } from "./database/database";
import { createLogger, type Logger } from "./logger/logger";

export interface Platform {
  config: Config;
  database: Database;
  logger: Logger;
}

export function createPlatform(env: Env): Platform {
  return {
    config: loadConfig(env),
    database: createDatabase(env.DB),
    logger: createLogger(),
  };
}
