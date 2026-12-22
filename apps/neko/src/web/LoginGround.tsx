import type { ReactNode } from "react";
import { StateTop } from "./StateTop.tsx";

/**
 * The login's page: Hoje's good top taking the whole window. On its own, so it stands from the
 * first frame, while the login's code is still on its way.
 */
export const LoginGround = ({ children }: { children?: ReactNode }) => (
  <main className="login-page">
    <StateTop tone="good">
      <div className="login">{children}</div>
    </StateTop>
  </main>
);
