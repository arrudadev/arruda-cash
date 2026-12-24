import { CircleUser } from "lucide-react";
import { useState } from "react";
import { SignOutDialog } from "@/features/auth/components/sign-out-dialog";
import { useSession } from "@/features/auth/hooks/use-session";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/global/components/ui/dropdown-menu";
import { sidebarItem } from "./sidebar-item";

export function AccountMenu() {
  const { data: session } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className={sidebarItem}>
          <CircleUser aria-hidden />
          Minha conta
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate p-2 text-sm font-normal">
              {session?.user.email}
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="my-0" />
            <DropdownMenuItem className="h-8 px-2" onClick={() => setSigningOut(true)}>
              Sair
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <SignOutDialog open={signingOut} onOpenChange={setSigningOut} />
    </>
  );
}
