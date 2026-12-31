import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, RefreshCw, Smartphone, Upload } from "lucide-react";
import { Cover } from "@/components/cover";
import { SectionTitle, TrackRow } from "@/components/track-row";
import { useLibrary, type Playlist } from "@/lib/music/library";
import { removeDownload } from "@/lib/music/downloads";
import { deleteAudioFile, saveAudioFile } from "@/lib/music/local-db";
import { formatBytes } from "@/lib/music/player-utils";
import { useNav } from "@/lib/music/nav";
import { isNativeApp, loadDeviceTracks, nativeBridge } from "@/lib/music/native";
import { usePlayer } from "@/lib/music/player";
import type { Track } from "@/lib/music/types";

type Tab = "likes" | "playlists" | "downloads" | "device" | "recent";

const TABS: { id: Tab; label: string }[] = [
  { id: "likes", label: "Curtidas" },
  { id: "playlists", label: "Playlists" },
  { id: "downloads", label: "Baixadas" },
  { id: "device", label: "Neste aparelho" },
  { id: "recent", label: "Recentes" },
];

export function LibraryView() {
  const view = useNav((s) => s.view);
  const go = useNav((s) => s.go);
  const initial = view.name === "library" ? (view.tab ?? "likes") : "likes";
  const [tab, setTab] = useState<Tab>(initial);
  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const likedIds = useLibrary((s) => s.likedIds);
  const recentIds = useLibrary((s) => s.recentIds);
  const localIds = useLibrary((s) => s.localIds);
  const downloadedIds = useLibrary((s) => s.downloadedIds);
  const downloadSizes = useLibrary((s) => s.downloadSizes);
  const [storageNote, setStorageNote] = useState<string | null>(null);
  const tracks = useLibrary((s) => s.tracks);
  const playlists = useLibrary((s) => s.playlists);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const addLocal = useLibrary((s) => s.addLocal);
  const removeLocal = useLibrary((s) => s.removeLocal);
  const playTrack = usePlayer((s) => s.playTrack);
  const [native] = useState(() => isNativeApp());
  const [deviceState, setDeviceState] = useState<
    "idle" | "checking" | "no-permission" | "denied" | "loading" | "ready" | "error"
  >("idle");
  const [deviceTracks, setDeviceTracks] = useState<Track[]>([]);

  const refreshDevice = useCallback(() => {
    const bridge = nativeBridge();
    if (!bridge) return;
    if (!bridge.hasAudioPermission()) {
      setDeviceState((prev) => (prev === "denied" ? "denied" : "no-permission"));
      return;
    }
    setDeviceState("loading");
    try {
      setDeviceTracks(loadDeviceTracks());
      setDeviceState("ready");
    } catch {
      setDeviceState("error");
    }
  }, []);

  useEffect(() => {
    if (!native || tab !== "device") return;
    window.__sintoniaPermissionResult = (granted: boolean) => {
      if (granted) refreshDevice();
      else setDeviceState("denied");
    };
    refreshDevice();
    return () => {
      delete window.__sintoniaPermissionResult;
    };
  }, [native, tab, refreshDevice]);

  function requestDevicePermission() {
    const bridge = nativeBridge();
    if (!bridge) return;
    setDeviceState("checking");
    bridge.requestAudioPermission();
  }

  const liked = likedIds.map((id) => tracks[id]).filter((track) => Boolean(track));
  const recents = recentIds.map((id) => tracks[id]).filter((track) => Boolean(track));
  const locals = localIds.map((id) => tracks[id]).filter((track) => Boolean(track));
  const downloads = downloadedIds.map((id) => tracks[id]).filter((track) => Boolean(track));
  const downloadsBytes = downloadedIds.reduce((sum, id) => sum + (downloadSizes[id] ?? 0), 0);

  useEffect(() => {
    if (tab !== "downloads") return;
    let live = true;
    navigator.storage
      ?.estimate?.()
      .then((estimate) => {
        if (!live || !estimate.quota) return;
        const usedPct = estimate.usage != null ? Math.round((estimate.usage / estimate.quota) * 100) : null;
        setStorageNote(
          usedPct != null && usedPct >= 80
            ? `Armazenamento do app em ${usedPct}%: apague downloads antigos se faltar espaço.`
            : null,
        );
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [tab]);

  async function onFiles(list: FileList | null) {
    if (!list?.length) return;
    for (const file of Array.from(list)) {
      try {
        const track = await saveAudioFile(file);
        addLocal(track);
        toast.success(`${track.title} entrou na biblioteca.`);
      } catch (reason) {
        toast.error(reason instanceof Error ? reason.message : "Não salvei o arquivo.");
      }
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden px-4 pt-4 pb-36 md:px-8 md:pt-8">
      <SectionTitle title="Biblioteca" subtitle="Curtidas, playlists e os arquivos deste aparelho" />
      <div className="flex w-full min-w-0 max-w-full gap-2 overflow-x-auto pb-1">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm ${
              tab === item.id ? "bg-primary text-primary-fg" : "bg-surface-2 text-fg"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "likes" ? (
        <section className="mt-6">
          {liked.length ? (
            <>
              <button
                type="button"
                onClick={() => playTrack(liked[0], liked)}
                className="mb-4 rounded-full bg-primary px-4 py-2 text-sm text-primary-fg"
              >
                Tocar curtidas
              </button>
              {liked.map((track) => (
                <TrackRow key={track.id} track={track} queue={liked} />
              ))}
            </>
          ) : (
            <Empty title="Nenhuma curtida ainda" body="Toque no coração de uma faixa do YouTube ou do aparelho." />
          )}
        </section>
      ) : null}

      {tab === "playlists" ? (
        <section className="mt-6">
          <form
            className="mb-4 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const id = createPlaylist(name);
              setName("");
              go({ name: "playlist", id });
            }}
          >
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nome da playlist"
              className="min-w-0 flex-1 rounded-full border border-border bg-surface px-4 py-3 text-sm text-fg outline-none"
            />
            <button type="submit" className="rounded-full bg-primary px-4 text-sm text-primary-fg">
              Criar
            </button>
          </form>
          {playlists.length === 0 ? <Empty title="Sem playlists" body="Dê um nome e comece a juntar faixas." /> : null}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {playlists.map((playlist) => (
              <PlaylistCard key={playlist.id} playlist={playlist} tracks={tracks} onOpen={() => go({ name: "playlist", id: playlist.id })} />
            ))}
          </div>
        </section>
      ) : null}


      {tab === "downloads" ? (
        <section className="mt-6">
          <div className="mb-3 flex items-center gap-2">
            <Download className="size-4 text-primary" />
            <p className="text-sm font-medium text-fg">Baixadas no app</p>
            <span className="text-xs text-muted">
              {downloads.length} {downloads.length === 1 ? "faixa" : "faixas"} · {formatBytes(downloadsBytes)}
            </span>
          </div>
          <p className="mb-4 text-sm text-muted text-pretty">
            Audius, Archive e podcasts baixados ficam guardados neste aparelho e tocam sem internet.
            Pra baixar: menu da faixa → “Baixar no app (offline)”.
          </p>
          {storageNote ? <p className="mb-4 text-sm text-danger">{storageNote}</p> : null}
          {downloads.length ? (
            <>
              <button
                type="button"
                onClick={() => playTrack(downloads[0], downloads)}
                className="mb-3 rounded-full bg-primary px-4 py-2 text-sm text-primary-fg"
              >
                Tocar baixadas
              </button>
              {downloads.map((track) => (
                <div key={track.id} className="flex items-center">
                  <div className="min-w-0 flex-1">
                    <TrackRow track={track} queue={downloads} />
                  </div>
                  <span className="hidden shrink-0 text-xs text-muted tabular-nums sm:block">
                    {formatBytes(downloadSizes[track.id] ?? 0)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover download de ${track.title}`}
                    onClick={() => void removeDownload(track)}
                    className="grid size-11 shrink-0 place-items-center text-muted"
                  >
                    <span className="text-xs">Remover</span>
                  </button>
                </div>
              ))}
            </>
          ) : (
            <Empty
              title="Nenhum download ainda"
              body="Busque no Audius, Archive ou Podcasts e use “Baixar no app (offline)” no menu da faixa."
            />
          )}
        </section>
      ) : null}

      {tab === "device" ? (
        <section className="mt-6">
          <input
            ref={inputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac,.opus"
            multiple
            className="hidden"
            onChange={(event) => void onFiles(event.target.files)}
          />
          {native ? (
            <div className="mb-6">
              <div className="mb-3 flex items-center gap-2">
                <Smartphone className="size-4 text-primary" />
                <p className="text-sm font-medium text-fg">Músicas do celular</p>
                {deviceState === "ready" ? (
                  <span className="text-xs text-muted">{deviceTracks.length} faixas</span>
                ) : null}
                <button
                  type="button"
                  onClick={refreshDevice}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs text-fg"
                >
                  <RefreshCw className="size-3.5" />
                  Atualizar
                </button>
              </div>
              {deviceState === "no-permission" || deviceState === "checking" ? (
                <div className="rounded-lg border border-border bg-surface px-4 py-6">
                  <p className="font-display text-2xl text-fg">Suas músicas, sem enviar uma por uma</p>
                  <p className="mt-1 text-sm text-muted">
                    Permita o acesso aos áudios do aparelho e tudo que já está baixado aparece aqui
                    automaticamente.
                  </p>
                  <button
                    type="button"
                    onClick={requestDevicePermission}
                    disabled={deviceState === "checking"}
                    className="mt-4 rounded-full bg-primary px-4 py-2.5 text-sm text-primary-fg disabled:opacity-60"
                  >
                    {deviceState === "checking" ? "Pedindo permissão…" : "Permitir acesso às músicas"}
                  </button>
                </div>
              ) : null}
              {deviceState === "denied" ? (
                <div className="rounded-lg border border-border bg-surface px-4 py-6">
                  <p className="font-display text-2xl text-fg">Permissão negada</p>
                  <p className="mt-1 text-sm text-muted">
                    Sem acesso aos áudios eu não consigo listar as músicas do celular. Você pode tentar de
                    novo ou enviar arquivos manualmente aqui embaixo.
                  </p>
                  <button
                    type="button"
                    onClick={requestDevicePermission}
                    className="mt-4 rounded-full bg-primary px-4 py-2.5 text-sm text-primary-fg"
                  >
                    Tentar de novo
                  </button>
                </div>
              ) : null}
              {deviceState === "loading" ? <p className="text-sm text-muted">Procurando músicas no aparelho…</p> : null}
              {deviceState === "error" ? (
                <p className="text-sm text-muted">Não consegui ler as músicas do aparelho. Toque em Atualizar.</p>
              ) : null}
              {deviceState === "ready" && deviceTracks.length === 0 ? (
                <Empty title="Nenhuma música no aparelho" body="Baixe uma música no celular e toque em Atualizar." />
              ) : null}
              {deviceState === "ready" && deviceTracks.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => playTrack(deviceTracks[0], deviceTracks)}
                    className="mb-3 rounded-full bg-primary px-4 py-2 text-sm text-primary-fg"
                  >
                    Tocar todas
                  </button>
                  {deviceTracks.map((track) => (
                    <TrackRow key={track.id} track={track} queue={deviceTracks} />
                  ))}
                </>
              ) : null}
            </div>
          ) : null}
          <p className="mb-2 text-sm font-medium text-fg">{native ? "Enviar manualmente" : "Enviar músicas"}</p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mb-4 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm text-primary-fg"
          >
            <Upload className="size-4" />
            Enviar músicas
          </button>
          <p className="mb-4 text-sm text-muted text-pretty">
            MP3, M4A, WAV e outros áudios enviados ficam só neste navegador. A busca continua trazendo o que você não tem, direto do YouTube.
          </p>
          {locals.length === 0 ? <Empty title="Nada enviado" body="Escolha os arquivos que você já tem." /> : null}
          {locals.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              queue={locals}
              onRemove={() => {
                void deleteAudioFile(track.id);
                removeLocal(track.id);
              }}
            />
          ))}
        </section>
      ) : null}

      {tab === "recent" ? (
        <section className="mt-6">
          {recents.length === 0 ? <Empty title="Histórico vazio" body="O que você tocar aparece aqui." /> : null}
          {recents.map((track) => (
            <TrackRow key={track.id} track={track} queue={recents} />
          ))}
        </section>
      ) : null}
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-6">
      <p className="font-display text-2xl text-fg">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </div>
  );
}

function PlaylistCard({
  playlist,
  tracks,
  onOpen,
}: {
  playlist: Playlist;
  tracks: Record<string, Track>;
  onOpen: () => void;
}) {
  const first = tracks[playlist.trackIds[0]];
  return (
    <button type="button" onClick={onOpen} className="rounded-lg bg-surface p-3 text-left">
      <span className="block aspect-square overflow-hidden rounded-md bg-surface-2">
        {first ? <Cover track={first} className="h-full w-full text-4xl" /> : <span className="grid h-full place-items-center font-display text-3xl text-primary">+</span>}
      </span>
      <span className="mt-2 block truncate text-sm font-medium text-fg">{playlist.name}</span>
      <span className="block text-xs text-muted">{playlist.trackIds.length} faixas</span>
    </button>
  );
}

export function PlaylistView({ id }: { id: string }) {
  const go = useNav((s) => s.go);
  const playlist = useLibrary((s) => s.playlists.find((item) => item.id === id));
  const tracks = useLibrary((s) => s.tracks);
  const renamePlaylist = useLibrary((s) => s.renamePlaylist);
  const deletePlaylist = useLibrary((s) => s.deletePlaylist);
  const removeFromPlaylist = useLibrary((s) => s.removeFromPlaylist);
  const playTrack = usePlayer((s) => s.playTrack);
  const [name, setName] = useState(playlist?.name ?? "");

  if (!playlist) {
    return (
      <div className="mx-auto max-w-3xl px-4 pt-8 pb-36">
        <p className="text-sm text-muted">Essa playlist não existe mais.</p>
        <button type="button" onClick={() => go({ name: "library", tab: "playlists" })} className="mt-3 text-sm text-primary">
          Voltar
        </button>
      </div>
    );
  }

  const queue = playlist.trackIds.map((trackId) => tracks[trackId]).filter((track) => Boolean(track));

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden px-4 pt-4 pb-36 md:px-8 md:pt-8">
      <button type="button" onClick={() => go({ name: "library", tab: "playlists" })} className="text-sm text-muted">
        Biblioteca
      </button>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          renamePlaylist(playlist.id, name);
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="min-w-0 flex-1 bg-transparent font-display text-4xl text-fg outline-none"
        />
      </form>
      <div className="mt-4 flex gap-2">
        {queue.length ? (
          <button
            type="button"
            onClick={() => playTrack(queue[0], queue)}
            className="rounded-full bg-primary px-4 py-2 text-sm text-primary-fg"
          >
            Tocar playlist
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => {
            deletePlaylist(playlist.id);
            go({ name: "library", tab: "playlists" });
          }}
          className="rounded-full border border-border px-4 py-2 text-sm text-danger"
        >
          Apagar
        </button>
      </div>
      <div className="mt-6">
        {queue.length === 0 ? <Empty title="Playlist vazia" body="Na busca, use o ícone de lista para adicionar faixas." /> : null}
        {queue.map((track) => (
          <TrackRow
            key={track.id}
            track={track}
            queue={queue}
            onRemove={() => removeFromPlaylist(playlist.id, track.id)}
          />
        ))}
      </div>
    </div>
  );
}
