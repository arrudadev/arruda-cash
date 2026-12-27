import { AccountsRepository } from "./modules/accounts/accounts.repository";
import { AccountsService } from "./modules/accounts/accounts.service";
import { BankSyncService } from "./modules/accounts/bank-sync.service";
import { PluggyClient } from "./modules/pluggy/pluggy.client";
import { PluggyService } from "./modules/pluggy/pluggy.service";
import { SyncConsumer } from "./modules/sync/sync.consumer";
import { SyncRepository } from "./modules/sync/sync.repository";
import { SyncService } from "./modules/sync/sync.service";
import { TransactionImportService } from "./modules/transactions/transaction-import.service";
import { TransactionsRepository } from "./modules/transactions/transactions.repository";
import type { PluggyConfig } from "./platform/config/config";
import type { Platform } from "./platform/platform";

/** The consumer of the queue, which has no session: the user of a message is the one who started the run. */
export function createQueueConsumer(platform: Platform) {
  const pluggy = createPluggyService(platform.config.pluggy);
  return new SyncConsumer(createSyncService(platform, pluggy), platform.logger).consume;
}

/** Used by the API, which starts a run, and by the consumer, which carries it on. */
export function createSyncService(
  { database, logger, syncQueue }: Platform,
  pluggy: PluggyService,
) {
  const accountsRepository = new AccountsRepository(database);

  return new SyncService({
    repository: new SyncRepository(database),
    pluggy,
    accounts: new AccountsService(accountsRepository, pluggy),
    banks: new BankSyncService(accountsRepository, pluggy, logger),
    transactions: new TransactionImportService(new TransactionsRepository(database), pluggy),
    queue: syncQueue,
    logger,
  });
}

export function createPluggyService(config: PluggyConfig | undefined) {
  return new PluggyService(
    config && {
      userId: config.ownerUserId,
      client: new PluggyClient({
        ...config,
        // Workers refuses `fetch` when it is called as a method of another object.
        fetch: (input, init) => fetch(input, init),
      }),
    },
  );
}
