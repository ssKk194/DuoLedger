"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Disc3,
  Pause,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  AmbientDreamPlayer,
  DREAM_PLAYLIST,
  type DreamTrack,
} from "@/lib/audio/ambient-synth";

interface DreamPlaceClientProps {
  userDisplayName: string;
  destinationHref: string;
  destinationLabel: string;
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

  const dateString = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);

  return { greeting, timeString, dateString };
}

export function DreamPlaceClient({
  userDisplayName,
  destinationHref,
  destinationLabel,
}: DreamPlaceClientProps) {
  const [now, setNow] = useState<Date | null>(null);
  const [currentTrack, setCurrentTrack] = useState<DreamTrack>(
    DREAM_PLAYLIST[0]
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.45);
  const [isMuted, setIsMuted] = useState(false);
  const playerRef = useRef<AmbientDreamPlayer | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const player = new AmbientDreamPlayer();
    playerRef.current = player;
    return () => {
      player.stop();
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    player.setVolume(isMuted ? 0 : volume);
  }, [volume, isMuted]);

  function togglePlay() {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.stop();
      setIsPlaying(false);
    } else {
      player.setVolume(isMuted ? 0 : volume);
      player.start(currentTrack);
      setIsPlaying(true);
    }
  }

  function selectTrack(track: DreamTrack) {
    setCurrentTrack(track);
    const player = playerRef.current;
    if (!player) return;
    player.setVolume(isMuted ? 0 : volume);
    player.start(track);
    setIsPlaying(true);
  }

  const clock = now ? getIstClockState(now) : null;

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#050507] text-white selection:bg-rose-500/40 selection:text-white">
      {/* Dynamic Black, White & Red atmospheric backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-[34rem] w-[34rem] animate-pulse rounded-full bg-rose-600/20 blur-[130px]" />
        <div
          className="absolute -bottom-40 right-[-10%] h-[38rem] w-[38rem] rounded-full bg-red-600/15 blur-[150px]"
          style={{ animation: "pulse 9s ease-in-out infinite" }}
        />
        <div className="absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-white/[0.04] blur-[120px]" />
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.8) 1px, transparent 0)",
            backgroundSize: "32px 32px",
          }}
        />
      </div>

      {/* Main full-page hero container */}
      <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col justify-between px-6 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12">
        {/* Top bar: subtle status & live IST clock */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.05] px-4 py-1.5 backdrop-blur-2xl">
            <span className="h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.9)]" />
            <span className="text-xs font-medium uppercase tracking-[0.22em] text-white/80">
              Dream Place
            </span>
          </div>

          <div className="flex items-center gap-3 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-xs text-white/70 backdrop-blur-2xl">
            <span>{clock ? clock.dateString : "Asia/Kolkata"}</span>
            <span className="h-1 w-1 rounded-full bg-rose-500" />
            <span className="font-medium text-white">
              {clock ? clock.timeString : "IST"}
            </span>
          </div>
        </header>

        {/* Center split: Left Hero Typography + Right Large Glass Playlist */}
        <section className="my-auto grid grid-cols-1 items-center gap-10 py-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Hero */}
          <div className="lg:col-span-7 space-y-7">
            <div className="space-y-4">
              <p className="inline-flex items-center gap-2 text-sm font-medium uppercase tracking-[0.26em] text-rose-400">
                <Sparkles className="h-4 w-4" />
                {clock ? clock.greeting : "Welcome"}
              </p>

              <h1 className="text-5xl font-semibold tracking-[-0.04em] text-white sm:text-7xl lg:text-[5.5rem] lg:leading-[0.95]">
                Duo<span className="text-rose-500">Ledger</span>
              </h1>

              <p className="text-xl font-medium tracking-tight text-white/90 sm:text-2xl">
                {userDisplayName}
              </p>

              <p className="max-w-lg text-sm leading-relaxed text-white/60 sm:text-base">
                A quiet space before the numbers. Breathe, listen, and step into
                your private &amp; shared financial workspace whenever you are
                ready.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href={destinationHref}
                className="group relative inline-flex items-center gap-3 overflow-hidden rounded-full border border-rose-400/40 bg-white px-7 py-4 text-sm font-semibold tracking-wide text-black shadow-[0_0_40px_rgba(244,63,94,0.28)] transition-all duration-300 hover:scale-[1.02] hover:bg-rose-500 hover:text-white active:scale-[0.98]"
              >
                <span>{destinationLabel}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </Link>

              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] px-6 py-4 text-sm font-medium text-white backdrop-blur-2xl transition-all duration-300 hover:border-rose-500/50 hover:bg-white/[0.1]"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-4 w-4 text-rose-400" />
                    <span>Sound On · {currentTrack.title}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 text-rose-400" />
                    <span>Play Ambient Sound</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Large Glassmorphic Music Playlist */}
          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-[2rem] border border-white/15 bg-white/[0.05] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-3xl sm:p-7">
              {/* Subtle red top highlight */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-rose-500/70 to-transparent" />

              {/* Now Playing Header */}
              <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
                <div className="flex items-center gap-4">
                  <div
                    className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/15 text-rose-400 ${
                      isPlaying ? "animate-[spin_10s_linear_infinite]" : ""
                    }`}
                  >
                    <Disc3 className="h-7 w-7" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-rose-400">
                      {isPlaying ? "Playing Peacefully" : "Ambient Playlist"}
                    </p>
                    <h2 className="mt-0.5 text-2xl font-semibold tracking-tight text-white">
                      {currentTrack.title}
                    </h2>
                    <p className="text-xs text-white/60">
                      {currentTrack.subtitle}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? "Pause music" : "Play music"}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500 text-white shadow-[0_0_25px_rgba(244,63,94,0.45)] transition-transform duration-200 hover:scale-105 active:scale-95"
                >
                  {isPlaying ? (
                    <Pause className="h-5 w-5" />
                  ) : (
                    <Play className="ml-0.5 h-5 w-5" />
                  )}
                </button>
              </div>

              {/* Track List */}
              <div className="mt-5 space-y-2.5">
                {DREAM_PLAYLIST.map((track, idx) => {
                  const active = track.id === currentTrack.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => selectTrack(track)}
                      className={`group flex w-full items-center justify-between rounded-2xl border px-4 py-3.5 text-left transition-all duration-200 ${
                        active
                          ? "border-rose-500/45 bg-white/[0.1] shadow-[0_0_24px_rgba(244,63,94,0.12)]"
                          : "border-white/[0.07] bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.06]"
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <span
                          className={`text-xs font-mono ${
                            active ? "text-rose-400" : "text-white/40"
                          }`}
                        >
                          0{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-medium text-white">
                              {track.title}
                            </p>
                            {active && isPlaying && (
                              <span className="inline-flex items-end gap-0.5 h-3">
                                <span className="w-0.5 h-2 animate-pulse rounded-full bg-rose-400" />
                                <span className="w-0.5 h-3 animate-pulse rounded-full bg-rose-500" />
                                <span className="w-0.5 h-1.5 animate-pulse rounded-full bg-rose-400" />
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-white/55">
                            {track.mood}
                          </p>
                        </div>
                      </div>

                      <span className="ml-3 shrink-0 text-xs font-medium text-white/50">
                        {track.durationLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Volume Control */}
              <div className="mt-5 flex items-center gap-3 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? "Unmute sound" : "Mute sound"}
                  className="rounded-full p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-rose-400" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-white/80" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    const next = Number.parseFloat(e.target.value);
                    setIsMuted(false);
                    setVolume(next);
                  }}
                  aria-label="Ambient volume"
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-rose-500"
                />
                <span className="w-9 text-right text-xs tabular-nums text-white/60">
                  {Math.round((isMuted ? 0 : volume) * 100)}%
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Footer subtle cue */}
        <footer className="flex items-center justify-between text-xs text-white/40">
          <span>Private &amp; Shared Ledger · INR (₹)</span>
          <span>Tap any track to listen softly</span>
        </footer>
      </main>
    </div>
  );
}
