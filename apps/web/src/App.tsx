import {
  constNull,
  createOwnerSecret,
  createStore,
  MnemonicFromString,
  mnemonicToOwnerSecret,
  NonEmptyTrimmedString100,
  type EvoluError,
  type OwnerSecret,
} from "@evolu/common";
import { createPasskeyAuth, type FailedPasskeyAuthState } from "@evolu/web";
import { Suspense, use, useEffect, useState, useSyncExternalStore, type FC } from "react";
import { Account } from "./components/Account.tsx";
import { ContactDetail } from "./components/ContactDetail.tsx";
import { Contacts } from "./components/Contacts.tsx";
import { Ask } from "./components/Ask.tsx";
import { TripView } from "./components/Trips.tsx";
import { RelaySync } from "./components/Sync.tsx";
import { DossierView } from "./components/Dossier.tsx";
import { Dream } from "./components/Dream.tsx";
import { Give } from "./components/Give.tsx";
import { Notifier } from "./components/Notifier.tsx";
import { Reminders } from "./components/Reminders.tsx";
import { Button, Card, ErrorBoundary, Muted } from "./components/ui.tsx";
import { appName, authMode, createApp, EvoluAppProvider, run, type App as EvoluApp } from "./db.ts";
import { NavContext, TAB_LABELS, type Tab, type View } from "./nav.tsx";

/** The started app lives outside React state so remounting Unlock doesn't lose it. */
const startedApp = createStore<Promise<EvoluApp> | null>(null);

/**
 * Passkey mode: a passkey (WebAuthn PRF) unlocks the device database that holds
 * your account secret. Where the browser keeps nothing (private windows) the
 * app runs in memory only.
 */
const startPromise =
  authMode === "passkey"
    ? run
        .orThrow(createPasskeyAuth({ appName, rpName: "Network", userName: "Network" }))
        .then((auth) => {
          if (auth.state.get().type === "NotPersisted")
            startedApp.set(createApp({ type: "InstantStart" }));
          return auth;
        })
    : (startedApp.set(createApp({ type: "InstantStart" })), null);

export const App: FC = () => {
  const error = useSyncExternalStore(run.deps.evoluError.subscribe, run.deps.evoluError.get, constNull);
  return (
    <div className="mx-auto min-h-screen w-full max-w-2xl px-4 pt-6 pb-16">
      <header className="mb-6 flex items-baseline justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Network</h1>
        <span className="text-xs text-slate-500">local-first · end-to-end encrypted</span>
      </header>
      {authMode === "instant" && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Development mode (VITE_AUTH=instant): no passkey protects this data. Don&apos;t enter real
          contacts here.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
          {evoluErrorMessage(error)}
        </p>
      )}
      <ErrorBoundary
        fallback={
          <Card>
            <Muted>The app couldn&apos;t start. See the console for details.</Muted>
            <div className="mt-3">
              <Button variant="primary" onClick={() => location.reload()}>
                Reload
              </Button>
            </div>
          </Card>
        }
      >
        <Suspense fallback={<Muted>Opening…</Muted>}>
          {startPromise ? <Unlock /> : <Started />}
        </Suspense>
      </ErrorBoundary>
    </div>
  );
};

const Started: FC = () => {
  const app = useSyncExternalStore(startedApp.subscribe, startedApp.get, startedApp.get);
  return app ? <Main app={app} /> : null;
};

type UnlockAction = "unlock" | "create" | "restore";

const Unlock: FC = () => {
  const auth = use(startPromise!);
  const state = useSyncExternalStore(auth.state.subscribe, auth.state.get, auth.state.get);
  const started = useSyncExternalStore(startedApp.subscribe, startedApp.get, startedApp.get);

  if (started) return <Main app={started} />;

  const unlock = (action: UnlockAction) => {
    void auth.unlock().then(() => {
      const unlocked = auth.state.get();
      if (unlocked.type === "Failed" && unlocked.error.type === "UnknownError")
        console.error("Unlocking failed:", unlocked.error.error);
      if (unlocked.type !== "Unlocked") return;
      const app = createApp({ type: "DeviceSecret", secret: unlocked.secret });
      startedApp.set(
        action === "unlock"
          ? app
          : app.then(async (app) => {
              if (action === "create") await addAccount(app, createOwnerSecret(run.deps));
              else await restoreAccount(app);
              return app;
            }),
      );
    });
  };

  if (state.type === "NotPersisted" || state.type === "Unlocking" || state.type === "Unlocked")
    return <Muted>Unlocking…</Muted>;

  return (
    <Card>
      <Muted>
        {state.hasDeviceSecret
          ? "Unlock your data on this device with your passkey."
          : "Create an account, or restore one from your recovery phrase. A passkey then protects it on this device."}
      </Muted>
      {state.type === "Failed" && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {unlockErrorMessage(state)}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {state.type === "StartingOver" ? (
          <Muted>Starting over…</Muted>
        ) : state.hasDeviceSecret ? (
          <Button variant="primary" onClick={() => unlock("unlock")}>
            {state.type === "Failed" ? "Try again" : "Unlock"}
          </Button>
        ) : (
          <>
            <Button variant="primary" onClick={() => unlock("create")}>
              Create account
            </Button>
            <Button onClick={() => unlock("restore")}>Restore from recovery phrase</Button>
          </>
        )}
        {state.type === "Failed" && state.canStartOver && (
          <Button
            variant="danger"
            onClick={() =>
              void auth.startOver({
                confirm: () =>
                  confirm("Start over? Data on this device comes back only from your recovery phrase (and only what has synced)."),
              })
            }
          >
            Start over
          </Button>
        )}
      </div>
    </Card>
  );
};

const addAccount = async (app: EvoluApp, secret: OwnerSecret) => {
  const added = await app.add(secret, NonEmptyTrimmedString100.orThrow("Me"));
  if (!added.ok && added.error.type === "UnknownError") alert("Creating the account failed. Try again.");
};

const restoreAccount = async (app: EvoluApp) => {
  const input = prompt("Enter your recovery phrase:");
  if (input == null) return;
  const mnemonic = MnemonicFromString.fromUnknown(input.trim());
  if (!mnemonic.ok) {
    alert("That isn't a valid recovery phrase.");
    return;
  }
  await addAccount(app, mnemonicToOwnerSecret(mnemonic.value));
};

/** A contact id from `?contact=…`, as used by notification clicks. */
const contactFromUrl = (url: string): string | null => new URL(url, location.origin).searchParams.get("contact");

const Main: FC<{ app: Promise<EvoluApp> }> = ({ app }) => {
  const [tab, setTab] = useState<Tab>("reminders");
  const [view, setView] = useState<View | null>(() => {
    const id = contactFromUrl(location.href);
    return id ? { type: "contact", contactId: id } : null;
  });

  useEffect(() => {
    if (contactFromUrl(location.href)) history.replaceState(null, "", "/");
    // A notification clicked while the app is already open.
    const onMessage = (e: MessageEvent<{ type?: string; url?: string }>) => {
      const id = e.data?.type === "open" && e.data.url ? contactFromUrl(e.data.url) : null;
      if (id) setView({ type: "contact", contactId: id });
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);

  const nav = {
    openContact: (id: string) => {
      setView({ type: "contact", contactId: id });
      window.scrollTo(0, 0);
    },
    openDossier: (id: string, meetingId: string | null = null) => {
      setView({ type: "dossier", contactId: id, meetingId });
      window.scrollTo(0, 0);
    },
    openTrip: (id: string) => {
      setView({ type: "trip", tripId: id });
      window.scrollTo(0, 0);
    },
    setTab: (t: Tab) => {
      setView(null);
      setTab(t);
    },
  };

  return (
    <EvoluAppProvider
      value={app}
      withoutAppOwner={
        <Card>
          <Muted>No account is open on this device. Reload to create or restore one.</Muted>
        </Card>
      }
    >
      <NavContext value={nav}>
        <nav className="mb-4 flex gap-1 rounded-xl bg-slate-200/60 p-1 dark:bg-slate-800/60">
          {(["reminders", "contacts", "ask", "give", "dream", "account"] as const).map((t) => (
            <button
              key={t}
              onClick={() => nav.setTab(t)}
              className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-medium ${
                tab === t && !view ? "bg-white shadow-sm dark:bg-slate-900" : "text-slate-600 dark:text-slate-400"
              }`}
            >
              {TAB_LABELS[t]}
            </button>
          ))}
        </nav>
        <ErrorBoundary fallback={<Muted>Your data couldn&apos;t load. See the console for details.</Muted>}>
          <Suspense fallback={<Muted>Loading…</Muted>}>
            <Notifier />
            <RelaySync />
            {view?.type === "contact" ? (
              <ContactDetail contactId={view.contactId} onBack={() => setView(null)} />
            ) : view?.type === "trip" ? (
              <TripView tripId={view.tripId} onBack={() => setView(null)} />
            ) : view?.type === "dossier" ? (
              <DossierView
                contactId={view.contactId}
                meetingId={view.meetingId}
                onBack={() => setView({ type: "contact", contactId: view.contactId })}
              />
            ) : (
              <>
                {tab === "reminders" && <Reminders />}
                {tab === "contacts" && <Contacts />}
                {tab === "ask" && <Ask />}
                {tab === "give" && <Give />}
                {tab === "dream" && <Dream />}
                {tab === "account" && <Account />}
              </>
            )}
          </Suspense>
        </ErrorBoundary>
      </NavContext>
    </EvoluAppProvider>
  );
};

const evoluErrorMessage = (error: EvoluError): string => {
  switch (error.type) {
    case "OtherBuildRunningError":
      return "Another version of this app is open in another tab. Close it to continue.";
    case "UnsupportedDbVersionError":
      return "Your data needs a newer version of this app. Close all its tabs and open it again.";
    case "DatabaseHeldError":
      return "Another tab holds your data. Close the app's other tabs, then reload.";
    case "UnknownError":
      return "Something went wrong. Close all tabs of this app and open it again.";
  }
};

const unlockErrorMessage = ({ error, hasDeviceSecret }: FailedPasskeyAuthState): string => {
  switch (error.type) {
    case "DeviceSecretKeyRefused":
      return hasDeviceSecret
        ? "The passkey prompt was dismissed, or the passkey is gone. Try again."
        : "The passkey prompt was dismissed or refused. Try again.";
    case "DeviceSecretKeyUnavailable":
      return "This passkey provider doesn't support the WebAuthn PRF extension. Try another (e.g. iCloud Keychain in Safari or Chrome, or Google Password Manager).";
    case "DeviceSecretUnwrapError":
      return "This passkey doesn't unlock the stored data.";
    case "UnknownError":
      return "Unlocking failed. See the console for details.";
  }
};
