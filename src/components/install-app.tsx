import { useSyncExternalStore } from "react";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Phone = "ios" | "android" | "desktop";

type InstallState = {
  prompt: InstallPrompt | null;
  installed: boolean;
  help: boolean;
};

const state: InstallState = { prompt: null, installed: false, help: false };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function standalone() {
  return (
    /SintoniaAndroid\//.test(navigator.userAgent) ||
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

if (typeof window !== "undefined") {
  if (standalone()) state.installed = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.prompt = event as InstallPrompt;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    state.installed = true;
    state.prompt = null;
    state.help = false;
    emit();
  });
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot() {
  return `${state.installed}:${state.prompt ? 1 : 0}:${state.help ? 1 : 0}`;
}

function phone(): Phone {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  const iPad = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iphone|ipad|ipod/i.test(ua) || iPad) return "ios";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

function iosBrowser() {
  if (typeof navigator === "undefined") return "safari";
  const ua = navigator.userAgent;
  if (/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua)) return "other";
  return "safari";
}

function Steps({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="mt-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ol className="mt-2 space-y-1 text-sm text-muted">
        {items.map((item, index) => (
          <li key={item}>
            {index + 1}. {item}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function InstallApp({ compact = false }: { compact?: boolean }) {
  const tick = useSyncExternalStore(subscribe, snapshot, snapshot);
  if (tick.startsWith("true")) return null;

  const kind = phone();
  const titleId = compact ? "install-title-m" : "install-title";

  async function install() {
    if (state.prompt && kind !== "ios") {
      await state.prompt.prompt();
      const choice = await state.prompt.userChoice;
      state.prompt = null;
      state.installed = choice.outcome === "accepted";
      emit();
      return;
    }
    state.help = true;
    emit();
  }

  return (
    <>
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? "ml-auto rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-fg"
            : "mx-3 mb-2 rounded-full bg-primary px-3 py-2 text-sm font-medium text-primary-fg"
        }
      >
        Instalar app
      </button>
      {state.help ? (
        <div className="fixed inset-0 z-50 grid place-items-end overflow-y-auto bg-black/60 p-4 md:place-items-center" role="dialog" aria-labelledby={titleId}>
          <div className="w-full max-w-sm rounded-2xl bg-surface p-5">
            <h2 id={titleId} className="text-lg font-semibold">
              Instalar o Sintonia
            </h2>
            <p className="mt-2 text-sm text-muted">
              O app publicado abre em tela cheia, com ícone na tela inicial. As músicas do YouTube continuam precisando de internet.
            </p>
            {kind === "ios" && iosBrowser() !== "safari" ? (
              <p className="mt-3 text-sm text-fg">Abra este link no Safari. No iPhone, Chrome e apps de mensagem não instalam o PWA.</p>
            ) : null}
            {kind !== "android" ? (
              <Steps
                title="iPhone e iPad"
                items={[
                  "Publique o app e abra o link no Safari.",
                  "Toque em Compartilhar.",
                  "Escolha Adicionar à Tela de Início.",
                ]}
              />
            ) : null}
            {kind !== "ios" ? (
              <Steps
                title="Android"
                items={[
                  "Publique o app e abra o link no Chrome.",
                  "Toque em Instalar app, aqui ou no menu do Chrome.",
                  "Confirme. O ícone entra na tela inicial e na gaveta de apps.",
                ]}
              />
            ) : null}
            <div className="mt-4 flex flex-col gap-2">
              {kind === "ios" ? (
                <a href="/?install=1&platform=ios" className="rounded-full bg-primary py-2 text-center text-sm font-medium text-primary-fg">
                  Ver passo a passo do iPhone
                </a>
              ) : null}
              {state.prompt && kind !== "ios" ? (
                <button type="button" onClick={install} className="rounded-full bg-primary py-2 text-sm font-medium text-primary-fg">
                  Instalar no Android
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  state.help = false;
                  emit();
                }}
                className="rounded-full bg-surface-2 py-2 text-sm"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
