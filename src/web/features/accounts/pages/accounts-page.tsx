import { Landmark } from "lucide-react";
import { type ReactNode, useState } from "react";
import { EmptyPage } from "@/global/components/empty-page";
import { LoadError } from "@/global/components/load-error";
import { Page } from "@/global/components/page";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { AccountPanel } from "../components/account-panel";
import { AccountsNotice } from "../components/accounts-notice";
import { AccountsSkeleton } from "../components/accounts-skeleton";
import { AddBankButton } from "../components/add-bank-button";
import { BankCard } from "../components/bank-card";
import { BankPanel } from "../components/bank-panel";
import { PluggyLink } from "../components/pluggy-link";
import { SyncButton } from "../components/sync-button";
import { useAccounts } from "../hooks/use-accounts";
import { useSyncAccounts } from "../hooks/use-sync-accounts";
import {
  type AccountsOverview,
  type Bank,
  formatSyncedAt,
  plural,
  syncingAccounts,
} from "../lib/accounts";

export function AccountsPage() {
  const accounts = useAccounts();

  if (accounts.data) {
    return <Accounts overview={accounts.data} />;
  }
  return (
    <Layout>
      {accounts.isError ? (
        <LoadError onRetry={() => accounts.refetch()} retrying={accounts.isFetching} />
      ) : (
        <>
          <Intro firstChoice={false} />
          <AccountsSkeleton />
        </>
      )}
    </Layout>
  );
}

function Layout({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <Page title="Bancos e cartões" backTo="/more" actions={actions}>
      {children}
    </Page>
  );
}

function Intro({ firstChoice }: { firstChoice: boolean }) {
  return (
    <p className="text-sm text-muted-foreground">
      Escolha de quais contas o app busca lançamentos.{" "}
      {firstChoice ? "Você pode mudar depois." : "Ao desligar uma, o que já entrou continua."}
    </p>
  );
}

function Accounts({ overview }: { overview: AccountsOverview }) {
  const [editing, setEditing] = useState<{ accountId: string; open: boolean }>();
  // Without a `bankId`, the panel adds a bank.
  const [bankPanel, setBankPanel] = useState<{ bankId?: string; open: boolean }>();
  const { banks } = overview;
  const addBank = () => setBankPanel({ open: true });

  return (
    <>
      {banks.length ? (
        <Banks
          overview={overview}
          onAddBank={addBank}
          onEditBank={(bankId) => setBankPanel({ bankId, open: true })}
          onEditAccount={(accountId) => setEditing({ accountId, open: true })}
        />
      ) : (
        <NoBanks canSync={overview.canSync} onAddBank={addBank} />
      )}
      {/* Outside of the lists above, so that adding the first bank does not remount them. */}
      <AccountPanel
        selected={findSelected(banks, editing?.accountId)}
        open={!!editing?.open}
        onClose={() => setEditing((current) => current && { ...current, open: false })}
      />
      <BankPanel
        bank={banks.find((bank) => bank.id === bankPanel?.bankId)}
        open={!!bankPanel?.open}
        onClose={() => setBankPanel((current) => current && { ...current, open: false })}
      />
    </>
  );
}

function NoBanks({ canSync, onAddBank }: { canSync: boolean; onAddBank: () => void }) {
  return (
    <Layout>
      <EmptyPage
        icon={Landmark}
        title="Nenhuma conta encontrada"
        description={
          canSync
            ? "Conecte seu banco no Meu Pluggy e adicione aqui o ID da conexão."
            : "A conexão com a Pluggy não está configurada para este usuário."
        }
      >
        {canSync && <AddBankButton variant="default" onClick={onAddBank} />}
        <PluggyLink />
      </EmptyPage>
    </Layout>
  );
}

interface BanksProps {
  overview: AccountsOverview;
  onAddBank: () => void;
  onEditBank: (bankId: string) => void;
  onEditAccount: (accountId: string) => void;
}

function Banks({ overview, onAddBank, onEditBank, onEditAccount }: BanksProps) {
  const isMobile = useIsMobile();
  const sync = useSyncAccounts();
  const { canSync, firstChoice, lastSyncedAt, banks } = overview;
  const chosen = syncingAccounts(banks).length;
  const firstChoiceLabel = chosen
    ? `Sincronizar ${plural(chosen, "conta", "contas")}`
    : "Sincronizar";
  const syncButton = { onClick: () => sync.mutate(), pending: sync.isPending };

  return (
    <Layout
      actions={
        <>
          {!isMobile && !firstChoice && lastSyncedAt && (
            <p className="text-sm text-muted-foreground">{formatSyncedAt(lastSyncedAt)}</p>
          )}
          {canSync && !isMobile && <AddBankButton onClick={onAddBank} />}
          {canSync && !isMobile && (
            <SyncButton {...syncButton} label={firstChoice ? firstChoiceLabel : "Sincronizar"} />
          )}
          {canSync && isMobile && !firstChoice && <SyncButton {...syncButton} />}
        </>
      }
    >
      <Intro firstChoice={firstChoice} />
      <AccountsNotice overview={overview} />
      {banks.map((bank) => (
        <BankCard
          key={bank.id}
          bank={bank}
          firstChoice={firstChoice}
          onEdit={() => onEditBank(bank.id)}
          onEditAccount={onEditAccount}
        />
      ))}
      {canSync && isMobile && <AddBankButton className="w-full" onClick={onAddBank} />}
      {canSync && (
        <p className="text-sm text-muted-foreground">
          Para incluir outro banco, conecte-o no Meu Pluggy e adicione a conexão aqui.
        </p>
      )}
      {canSync && isMobile && firstChoice && (
        // Stays above the bottom bar, which is 65 px high.
        <div className="sticky bottom-16.25 -mx-4 mt-auto -mb-4 bg-background p-4">
          <SyncButton {...syncButton} label={firstChoiceLabel} className="w-full" />
        </div>
      )}
    </Layout>
  );
}

function findSelected(banks: Bank[], accountId: string | undefined) {
  for (const bank of banks) {
    const account = bank.accounts.find((candidate) => candidate.id === accountId);
    if (account) {
      return { bank, account };
    }
  }
  return undefined;
}
