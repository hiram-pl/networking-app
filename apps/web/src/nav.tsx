import { createContext, useContext } from "react";

export type Tab = "reminders" | "contacts" | "ask" | "give" | "dream" | "account";

export const TAB_LABELS: Record<Tab, string> = {
  reminders: "Today",
  contacts: "People",
  ask: "Ask",
  give: "Give",
  dream: "Dream",
  account: "Me",
};

/** What's open on top of the tabs. */
export type View =
  | { readonly type: "contact"; readonly contactId: string }
  | { readonly type: "dossier"; readonly contactId: string; readonly meetingId: string | null }
  | { readonly type: "trip"; readonly tripId: string };

export interface Nav {
  readonly openContact: (contactId: string) => void;
  readonly openDossier: (contactId: string, meetingId?: string | null) => void;
  readonly openTrip: (tripId: string) => void;
  readonly setTab: (tab: Tab) => void;
}

export const NavContext = createContext<Nav>({ openContact: () => {}, openDossier: () => {}, openTrip: () => {}, setTab: () => {} });

export const useNav = () => useContext(NavContext);
