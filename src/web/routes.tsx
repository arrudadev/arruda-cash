import { Navigate, type RouteObject } from "react-router";
import { RequireAuth } from "./features/auth/components/require-auth";
import { LoginPage } from "./features/auth/pages/login-page";
import { HomePage } from "./features/home/pages/home-page";
import { ErrorPage } from "./global/components/error-page";

export const routes: RouteObject[] = [
  {
    ErrorBoundary: ErrorPage,
    children: [
      { path: "/login", element: <LoginPage /> },
      {
        element: <RequireAuth />,
        children: [{ path: "/", element: <HomePage /> }],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];
