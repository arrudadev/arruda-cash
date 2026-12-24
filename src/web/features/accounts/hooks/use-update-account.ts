import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiRequest } from "@/global/lib/api-client";
import {
  type AccountsOverview,
  accountsQueryKey,
  changeAccount,
  findAccount,
} from "../lib/accounts";

const mutationKey = ["accounts", "update"];

interface Change {
  id: string;
  syncEnabled: boolean;
}

/** Turns the synchronization of an account on or off, showing it before the API answers. */
export function useUpdateAccount() {
  const queryClient = useQueryClient();

  const show = ({ id, syncEnabled }: Change) =>
    queryClient.setQueryData<AccountsOverview>(
      accountsQueryKey,
      (current) => current && changeAccount(current, id, { syncEnabled }),
    );

  return useMutation({
    mutationKey,
    mutationFn: ({ id, syncEnabled }: Change) =>
      apiRequest(`/api/accounts/${id}`, { method: "PATCH", body: { syncEnabled } }),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: accountsQueryKey });
      const overview = queryClient.getQueryData<AccountsOverview>(accountsQueryKey);
      const previous = overview && findAccount(overview, change.id)?.syncEnabled;
      show(change);
      return { previous };
    },
    // Only this account goes back, so that another one being saved is left as it is.
    onError: (_, { id }, context) => {
      if (context?.previous !== undefined) {
        show({ id, syncEnabled: context.previous });
      }
      toast.error("Não foi possível salvar. Tente de novo.");
    },
    // Loading the list while another change is on its way would undo it on the screen.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) === 1) {
        return queryClient.invalidateQueries({ queryKey: accountsQueryKey });
      }
    },
  });
}
