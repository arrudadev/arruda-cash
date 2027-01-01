import { Outlet, type RouteObject } from "react-router";
import { AccountsPage } from "./features/accounts/pages/accounts-page";
import { RequireAuth } from "./features/auth/components/require-auth";
import { ConsentPage } from "./features/auth/pages/consent-page";
import { LoginPage } from "./features/auth/pages/login-page";
import { CategoriesPage } from "./features/categories/pages/categories-page";
import { CommitmentsPage } from "./features/commitments/pages/commitments-page";
import { AppLayout } from "./features/navigation/components/app-layout";
import { MorePage } from "./features/navigation/pages/more-page";
import { OverviewPage } from "./features/overview/pages/overview-page";
import { TransactionsPage } from "./features/transactions/pages/transactions-page";
import { ErrorPage } from "./global/components/error-page";
import { NotFoundPage } from "./global/components/not-found-page";
import { Toaster } from "./global/components/toaster";

export const routes: RouteObject[] = [
  {
    ErrorBoundary: ErrorPage,
    element: (
      <>
        <Outlet />
        <Toaster />
      </>
    ),
    children: [
      { path: "/login", element: <LoginPage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: "/consent", element: <ConsentPage /> },
          {
            element: <AppLayout />,
            children: [
              { path: "/", element: <OverviewPage /> },
              { path: "/transactions", element: <TransactionsPage /> },
              { path: "/commitments", element: <CommitmentsPage /> },
              { path: "/categories", element: <CategoriesPage /> },
              { path: "/accounts", element: <AccountsPage /> },
              { path: "/more", element: <MorePage /> },
            ],
          },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
