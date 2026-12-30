import { Outlet } from "react-router";
import { useSyncWatcher } from "@/features/sync/hooks/use-sync-watcher";
import { AppBrand } from "./app-brand";
import { BottomBar } from "./bottom-bar";
import { Sidebar } from "./sidebar";

export function AppLayout() {
  useSyncWatcher();

  return (
    <div className="flex min-h-svh flex-col md:flex-row">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="px-4 pt-3 md:hidden">
          <AppBrand />
        </header>
        <Outlet />
      </div>
      <BottomBar />
    </div>
  );
}
