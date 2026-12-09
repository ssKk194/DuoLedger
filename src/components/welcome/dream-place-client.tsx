"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CloudRain,
  Disc3,
  Link2,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { AmbientDreamPlayer } from "@/lib/audio/ambient-synth";
import { DynamicBridgeCanvas } from "@/components/welcome/dynamic-bridge-canvas";

interface DreamPlaceClientProps {
  userDisplayName: string;
  destinationHref: string;
  destinationLabel: string;
  scriptFontClassName: string;
}

interface SpotifyEntry {
  id: string;
  title: string;
  subtitle: string;
  spotifyType: "track" | "album" | "playlist";
  spotifyId: string;
  hasRainTexture?: boolean;
  isCustom?: boolean;
}

const DEFAULT_SPOTIFY_TRACKS: SpotifyEntry[] = [
  {
    id: "barsaat",
    title: "Barsaat",
    subtitle: "Judaiyaan · Darshan Raval",
    spotifyType: "album",
    spotifyId: "5MCldCOlwx5Urapk5B3jsT",
    hasRainTexture: true,
  },
  {
    id: "banjaara",
    title: "Banjaara",
    subtitle: "Ek Villain · Mohammed Irfan",
    spotifyType: "track",
    spotifyId: "4eFnk661RcdOuH9ajiTO3j",
    hasRainTexture: true,
  },
  {
    id: "safar",
    title: "Safar",
    subtitle: "Jab Harry Met Sejal · Pritam",
    spotifyType: "track",
    spotifyId: "33eJmIZa120bU2U4pG5VwE",
    hasRainTexture: false,
  },
  {
    id: "chandni",
    title: "Meri Chandni",
    subtitle: "Midnight Calm · Spotify",
    spotifyType: "track",
    spotifyId: "0LA6KOdvQMrCPlqQv3CgYD",
    hasRainTexture: true,
  },
];

const CUSTOM_SPOTIFY_STORAGE_KEY = "duoledger_dream_spotify_v1";

function parseSpotifyUrl(
  raw: string
): { spotifyType: "track" | "album" | "playlist"; spotifyId: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Support spotify:track:ID or https://open.spotify.com/track/ID?...
  const uriMatch = trimmed.match(/^spotify:(track|album|playlist):([A-Za-z0-9]+)/);
  if (uriMatch) {
    return {
      spotifyType: uriMatch[1] as "track" | "album" | "playlist",
      spotifyId: uriMatch[2],
    };
  }

  const urlMatch = trimmed.match(
    /open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist)\/([A-Za-z0-9]+)/
  );
  if (urlMatch) {
    return {
      spotifyType: urlMatch[1] as "track" | "album" | "playlist",
      spotifyId: urlMatch[2],
    };
  }

  return null;
}

function getIstClockState(now: Date) {
  const hourFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hour12: false,
  });
  const hour = Number.parseInt(hourFormatter.format(now), 10);

  let greeting = "Good Evening";
  if (hour >= 5 && hour < 12) greeting = "Good Morning";
  else if (hour >= 12 && hour < 17) greeting = "Good Afternoon";
  else if (hour >= 22 || hour < 5) greeting = "Late Night Calm";

  const timeString = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  return { greeting, timeString };
}

export function DreamPlaceClient({
  userDisplayName,
  destinationHref,
  destinationLabel,
  scriptFontClassName,
}: DreamPlaceClientProps) {
  const [now, setNow] = useState<Date | null>(null);
  const [tracks, setTracks] = useState<SpotifyEntry[]>(DEFAULT_SPOTIFY_TRACKS);
  const [selectedId, setSelectedId] = useState<string>(
    DEFAULT_SPOTIFY_TRACKS[0].id
  );

  // Custom Spotify link input
  const [showAddForm, setShowAddForm] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  // Slight ambient sound bed alongside Spotify
  const [ambientOn, setAmbientOn] = useState(false);
  const [ambientLevel, setAmbientLevel] = useState(0.14);
  const ambientRef = useRef<AmbientDreamPlayer | null>(null);

  // Multi-directional pointer state (-1 .. 1)
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const [glassSpot, setGlassSpot] = useState({ x: 50, y: 30 });
  const cardRef = useRef<HTMLDivElement | null>(null);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === selectedId) ?? tracks[0],
    [tracks, selectedId]
  );

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

  // Load saved custom Spotify tracks from localStorage
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CUSTOM_SPOTIFY_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as SpotifyEntry[];
      if (Array.isArray(saved) && saved.length > 0) {
        setTracks([...DEFAULT_SPOTIFY_TRACKS, ...saved]);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const ambient = new AmbientDreamPlayer();
    ambientRef.current = ambient;
    return () => {
      ambient.stop();
      ambientRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ambient = ambientRef.current;
    if (!ambient) return;
    if (ambientOn) {
      ambient.setVolume(ambientLevel);
      ambient.startAmbientBed(currentTrack.hasRainTexture ?? true);
    } else {
      ambient.stop();
    }
  }, [ambientOn, currentTrack.hasRainTexture]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (ambientOn && ambientRef.current) {
      ambientRef.current.setVolume(ambientLevel);
    }
  }, [ambientLevel, ambientOn]);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const nx = (e.clientX / window.innerWidth - 0.5) * 2;
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    setPointer({ x: nx, y: ny });

    if (cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      setGlassSpot({
        x: ((e.clientX - rect.left) / rect.width) * 100,
        y: ((e.clientY - rect.top) / rect.height) * 100,
      });
    }
  }

  function handleAddSpotifyTrack(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseSpotifyUrl(customUrl);
    if (!parsed) {
      setUrlError("Paste a valid Spotify track, album, or playlist URL");
      return;
    }
    setUrlError(null);

    const entry: SpotifyEntry = {
      id: `spotify-${Date.now()}`,
      title: customTitle.trim() || "Custom Spotify",
      subtitle: `Spotify ${parsed.spotifyType}`,
      spotifyType: parsed.spotifyType,
      spotifyId: parsed.spotifyId,
      hasRainTexture: true,
      isCustom: true,
    };

    const next = [...tracks, entry];
    setTracks(next);
    setSelectedId(entry.id);
    setCustomTitle("");
    setCustomUrl("");
    setShowAddForm(false);

    try {
      const customOnly = next.filter((t) => t.isCustom);
      window.localStorage.setItem(
        CUSTOM_SPOTIFY_STORAGE_KEY,
        JSON.stringify(customOnly)
      );
    } catch {
      // ignore
    }
  }

  function removeCustomTrack(id: string) {
    const next = tracks.filter((t) => t.id !== id);
    setTracks(next);
    if (selectedId === id && next[0]) {
      setSelectedId(next[0].id);
    }
    try {
      const customOnly = next.filter((t) => t.isCustom);
      window.localStorage.setItem(
        CUSTOM_SPOTIFY_STORAGE_KEY,
        JSON.stringify(customOnly)
      );
    } catch {
      // ignore
    }
  }

  const clock = now ? getIstClockState(now) : null;
  const spotifyEmbedSrc = `https://open.spotify.com/embed/${currentTrack.spotifyType}/${currentTrack.spotifyId}?utm_source=generator&theme=0`;

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setPointer({ x: 0, y: 0 })}
      className="relative min-h-screen w-full overflow-hidden bg-[#040406] text-white selection:bg-rose-500/40 selection:text-white"
    >
      {/* Dynamic 3D Perspective Suspension Bridge reacting to pointer from all directions */}
      <DynamicBridgeCanvas
        pointerX={pointer.x}
        pointerY={pointer.y}
        ambientRain={ambientOn || Boolean(currentTrack.hasRainTexture)}
      />

      {/* Subtle vignette so center typography pops cleanly */}
      <div className="pointer-events-none fixed inset-0 z-[1] bg-[radial-gradient(circle_at_center,transparent_28%,rgba(0,0,0,0.68)_100%)]" />

      {/* Main Hero Overlay */}
      <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col justify-between px-5 py-6 sm:px-10 sm:py-8 lg:px-14 lg:py-10">
        {/* Top Bar matching reference (brand left, clean links center, live IST right) */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/welcome" className="leading-none select-none">
            <span
              className={`${scriptFontClassName} block text-xl text-rose-400 -mb-1`}
            >
              duo
            </span>
            <span className="block text-sm font-bold tracking-wider text-white">
              ledger
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-xs font-medium tracking-wide text-white/80 md:flex">
            <Link
              href="/dashboard"
              className="transition-colors hover:text-white"
            >
              Dashboard
            </Link>
            <Link
              href="/shared-ledger"
              className="transition-colors hover:text-white"
            >
              Shared Ledger
            </Link>
            <Link
              href="/accounts"
              className="transition-colors hover:text-white"
            >
              Accounts
            </Link>
            <Link
              href="/loans"
              className="transition-colors hover:text-white"
            >
              Loans
            </Link>
          </nav>

          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs text-white/85 shadow-[inset_0_1px_1px_rgba(255,255,255,0.28)] backdrop-blur-2xl">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.9)]" />
            <span>{clock ? clock.greeting : "Welcome"}</span>
            <span className="text-white/40">·</span>
            <span className="font-semibold tabular-nums">
              {clock ? clock.timeString : "IST"}
            </span>
          </div>
        </header>

        {/* Centerpiece: Cursive Script + Massive Bold Title floating over the Bridge */}
        <section
          className="my-auto grid grid-cols-1 items-center gap-8 py-6 lg:grid-cols-12 lg:gap-10"
          style={{ perspective: "1400px" }}
        >
          {/* Left / Center Hero Typography */}
          <div
            className="lg:col-span-7 flex flex-col justify-center transition-transform duration-200 ease-out"
            style={{
              transform: `rotateX(${-pointer.y * 3.5}deg) rotateY(${pointer.x * 4.5}deg) translateZ(20px)`,
            }}
          >
            <div className="relative inline-block select-none">
              {/* Flowing Script Accent overlapping top-right like 'amazing' over 'Amazonia' */}
              <span
                className={`${scriptFontClassName} pointer-events-none relative z-20 -mb-5 block pl-14 text-4xl text-rose-400 drop-shadow-[0_6px_22px_rgba(244,63,94,0.65)] sm:-mb-8 sm:pl-28 sm:text-6xl lg:-mb-10 lg:pl-36 lg:text-7xl`}
              >
                peaceful
              </span>

              {/* 3D Depth Shadow Layer */}
              <h1
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-[2.1rem] text-[3.85rem] font-extrabold leading-[0.92] tracking-[-0.045em] text-rose-600/25 blur-[2px] sm:top-[3.1rem] sm:text-[6.2rem] lg:top-[3.6rem] lg:text-[7.75rem]"
              >
                DuoLedger
              </h1>

              {/* Foreground Bold Display Title */}
              <h1 className="relative z-10 text-[3.85rem] font-extrabold leading-[0.92] tracking-[-0.045em] [text-shadow:0_16px_42px_rgba(0,0,0,0.9)] sm:text-[6.2rem] lg:text-[7.75rem]">
                <span className="bg-gradient-to-b from-white via-white to-white/75 bg-clip-text text-transparent">
                  Duo
                </span>
                <span className="bg-gradient-to-b from-white via-rose-100 to-rose-500 bg-clip-text text-transparent">
                  Ledger
                </span>
              </h1>
            </div>

            {/* Reference-style left vertical accent bar + user name + Enter Workspace pill */}
            <div className="mt-8 flex flex-col items-start gap-6 sm:mt-10">
              <div className="border-l-2 border-rose-500/90 pl-4">
                <p className="text-xl font-medium tracking-tight text-white sm:text-2xl">
                  {userDisplayName}
                </p>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-white/70 sm:text-sm">
                  Move your pointer in any direction to look across the bridge.
                  Listen directly on Spotify with soft ambient rain before
                  entering your workspace.
                </p>
              </div>

              <Link
                href={destinationHref}
                className="group inline-flex items-center gap-3 rounded-full border border-white/45 bg-white/[0.1] px-7 py-3.5 text-sm font-semibold tracking-wide text-white shadow-[0_14px_40px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-2xl transition-all duration-300 hover:scale-[1.03] hover:border-rose-400 hover:bg-rose-500 hover:text-white active:scale-[0.98]"
              >
                <Play className="h-3.5 w-3.5 fill-current text-rose-400 transition-colors group-hover:text-white" />
                <span>{destinationLabel}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
            </div>
          </div>

          {/* Right Side: Liquid Glass Spotify Player + Slight Ambient Bed */}
          <div
            ref={cardRef}
            className="lg:col-span-5 transition-transform duration-200 ease-out"
            style={{
              transform: `rotateX(${-pointer.y * 4}deg) rotateY(${pointer.x * 5}deg) translateZ(28px)`,
            }}
          >
            <div className="relative overflow-hidden rounded-[2rem] border border-white/20 bg-black/45 p-5 shadow-[0_28px_80px_rgba(0,0,0,0.78),inset_0_1px_1.5px_rgba(255,255,255,0.38)] backdrop-blur-[38px] sm:p-6">
              {/* Liquid Glass dynamic cursor sheen */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `radial-gradient(380px circle at ${glassSpot.x}% ${glassSpot.y}%, rgba(255,255,255,0.14), rgba(244,63,94,0.08) 40%, transparent 72%)`,
                }}
              />
              <div className="pointer-events-none absolute inset-x-8 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-white/70 to-transparent" />

              {/* Header */}
              <div className="relative flex items-center justify-between gap-3 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/20 text-rose-300">
                    <Disc3 className="h-5 w-5 animate-[spin_10s_linear_infinite]" />
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-400">
                      Spotify · Direct
                    </p>
                    <h2 className="text-base font-semibold text-white">
                      {currentTrack.title}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddForm((s) => !s)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/[0.08] px-3 py-1.5 text-[11px] font-medium text-white transition hover:border-rose-400/60 hover:bg-white/15"
                >
                  <Plus className="h-3 w-3 text-rose-400" />
                  <span>Spotify Link</span>
                </button>
              </div>

              {/* Optional Add Spotify URL Form */}
              {showAddForm && (
                <form
                  onSubmit={handleAddSpotifyTrack}
                  className="relative mb-3 space-y-2 rounded-2xl border border-white/15 bg-white/[0.06] p-3"
                >
                  <input
                    type="text"
                    placeholder="Song title (e.g. Barsaat)"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white placeholder:text-white/40 focus:border-rose-400 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Link2 className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-white/40" />
                      <input
                        type="text"
                        placeholder="Paste https://open.spotify.com/track/..."
                        value={customUrl}
                        onChange={(e) => setCustomUrl(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-black/50 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-white/40 focus:border-rose-400 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-400"
                    >
                      Add
                    </button>
                  </div>
                  {urlError && (
                    <p className="text-[11px] text-rose-400">{urlError}</p>
                  )}
                </form>
              )}

              {/* Track Pills */}
              <div className="relative mb-3 flex flex-wrap gap-1.5">
                {tracks.map((track) => {
                  const active = track.id === currentTrack.id;
                  return (
                    <div
                      key={track.id}
                      className={`inline-flex items-center rounded-full border text-xs transition ${
                        active
                          ? "border-rose-400/60 bg-rose-500/25 text-white shadow-[0_0_16px_rgba(244,63,94,0.3)]"
                          : "border-white/15 bg-white/[0.05] text-white/75 hover:border-white/30 hover:text-white"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(track.id)}
                        className="px-3 py-1.5 font-medium"
                      >
                        {track.title}
                      </button>
                      {track.isCustom && (
                        <button
                          type="button"
                          onClick={() => removeCustomTrack(track.id)}
                          aria-label={`Remove ${track.title}`}
                          className="pr-2 text-white/50 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Real Spotify Embed Player */}
              <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black/60">
                <iframe
                  key={spotifyEmbedSrc}
                  src={spotifyEmbedSrc}
                  width="100%"
                  height="152"
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  loading="lazy"
                  title={`Spotify player for ${currentTrack.title}`}
                  className="block w-full border-0"
                />
              </div>

              {/* Slight Ambient Rain/Pad Layer alongside Spotify */}
              <div className="relative mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => setAmbientOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    ambientOn
                      ? "border-rose-400/60 bg-rose-500/25 text-rose-200"
                      : "border-white/15 bg-white/[0.05] text-white/70 hover:text-white"
                  }`}
                >
                  <CloudRain className="h-3.5 w-3.5" />
                  <span>Slight Ambient {ambientOn ? "On" : "Off"}</span>
                </button>

                {ambientOn && (
                  <div className="flex flex-1 items-center gap-2 min-w-[120px]">
                    <input
                      type="range"
                      min={0.04}
                      max={0.32}
                      step={0.01}
                      value={ambientLevel}
                      onChange={(e) =>
                        setAmbientLevel(Number.parseFloat(e.target.value))
                      }
                      aria-label="Slight ambient volume"
                      className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-rose-500"
                    />
                    <span className="w-8 text-right text-[11px] tabular-nums text-white/65">
                      {Math.round(ambientLevel * 100)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Subtle Cue */}
        <footer className="flex items-center justify-between text-[11px] text-white/45">
          <span>DuoLedger · Private &amp; Shared</span>
          <span>Pointer shifts bridge perspective dynamically</span>
        </footer>
      </main>
    </div>
  );
}
