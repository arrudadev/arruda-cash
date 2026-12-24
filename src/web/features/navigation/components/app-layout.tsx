import { Outlet } from "react-router";
import { BottomBar } from "./bottom-bar";
import { Sidebar } from "./sidebar";

export function AppLayout() {
  return (
    <div className="flex min-h-svh flex-col md:flex-row">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Outlet />
      </div>
      <BottomBar />
    </div>
  );
}
