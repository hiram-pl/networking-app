import { createContext, useContext } from "react";

export type Tab = "reminders" | "contacts" | "account";

export interface Nav {
  readonly openContact: (contactId: string) => void;
  readonly setTab: (tab: Tab) => void;
}

export const NavContext = createContext<Nav>({ openContact: () => {}, setTab: () => {} });

export const useNav = () => useContext(NavContext);
