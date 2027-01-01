import { Outlet } from "react-router";
import { useSyncWatcher } from "@/features/sync/hooks/use-sync-watcher";
import { useKeptMonth } from "../hooks/use-kept-month";
import { AppBrand } from "./app-brand";
import { BottomBar } from "./bottom-bar";
import { Sidebar } from "./sidebar";

export function AppLayout() {
  useSyncWatcher();
  const month = useKeptMonth();

  return (
    <div className="flex min-h-svh flex-col md:flex-row">
      <Sidebar month={month} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="px-4 pt-3 md:hidden">
          <AppBrand />
        </header>
        <Outlet />
      </div>
      <BottomBar month={month} />
    </div>
  );
}
