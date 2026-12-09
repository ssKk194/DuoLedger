"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CloudRain,
  Disc3,
  Music2,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  AmbientDreamPlayer,
  DREAM_PLAYLIST,
  type DreamTrack,
} from "@/lib/audio/ambient-synth";
import {
  deleteStoredAudioTrack,
  getAllStoredAudioTracks,
  saveStoredAudioTrack,
} from "@/lib/audio/dream-track-store";

interface DreamPlaceClientProps {
  userDisplayName: string;
  destinationHref: string;
  destinationLabel: string;
}

interface PlaylistItem extends DreamTrack {
  audioUrl: string | null;
  hasOriginalAudio: boolean;
  isCustomTrack?: boolean;
  fileName?: string;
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
    second: "2-digit",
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

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function DreamPlaceClient({
  userDisplayName,
  destinationHref,
  destinationLabel,
}: DreamPlaceClientProps) {
  const [now, setNow] = useState<Date | null>(null);

  // Base tracks + user-attached / custom tracks from IndexedDB
  const [tracks, setTracks] = useState<PlaylistItem[]>(() =>
    DREAM_PLAYLIST.map((t) => ({
      ...t,
      audioUrl: `/audio/${t.id}.mp3`,
      hasOriginalAudio: false,
    }))
  );
  const [selectedId, setSelectedId] = useState<string>(DREAM_PLAYLIST[0].id);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [songVolume, setSongVolume] = useState(0.75);
  const [isMuted, setIsMuted] = useState(false);
  const [ambientEnabled, setAmbientEnabled] = useState(true);
  const [ambientLevel, setAmbientLevel] = useState(0.14);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playingMode, setPlayingMode] = useState<"original" | "synth">("synth");

  // 3D depth & liquid glass pointer state
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, px: 0, py: 0 });
  const [glassSpot, setGlassSpot] = useState({ x: 50, y: 30 });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ambientRef = useRef<AmbientDreamPlayer | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const addSongInputRef = useRef<HTMLInputElement | null>(null);
  const attachTargetIdRef = useRef<string | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === selectedId) ?? tracks[0],
    [tracks, selectedId]
  );

  // Live IST clock ticking every second
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Load saved original songs from IndexedDB & probe /audio/<id>.mp3
  useEffect(() => {
    let cancelled = false;

    async function hydrateTracks() {
      const stored = await getAllStoredAudioTracks().catch(() => []);
      if (cancelled) return;

      const storedMap = new Map(stored.map((item) => [item.id, item]));
      const builtIds = new Set(DREAM_PLAYLIST.map((t) => t.id));

      // Check optional static files in public/audio/
      const staticAvailability = await Promise.all(
        DREAM_PLAYLIST.map(async (t) => {
          if (storedMap.has(t.id)) return true;
          try {
            const res = await fetch(`/audio/${t.id}.mp3`, { method: "HEAD" });
            return res.ok;
          } catch {
            return false;
          }
        })
      );
      if (cancelled) return;

      const merged: PlaylistItem[] = DREAM_PLAYLIST.map((t, idx) => {
        const saved = storedMap.get(t.id);
        if (saved) {
          const url = URL.createObjectURL(saved.blob);
          objectUrlsRef.current.push(url);
          return {
            ...t,
            audioUrl: url,
            hasOriginalAudio: true,
            fileName: saved.fileName,
          };
        }
        return {
          ...t,
          audioUrl: staticAvailability[idx] ? `/audio/${t.id}.mp3` : null,
          hasOriginalAudio: staticAvailability[idx],
        };
      });

      // Append any extra custom songs added by user
      for (const saved of stored) {
        if (builtIds.has(saved.id)) continue;
        const url = URL.createObjectURL(saved.blob);
        objectUrlsRef.current.push(url);
        merged.push({
          id: saved.id,
          title:
            saved.customTitle ||
            saved.fileName.replace(/\.[^/.]+$/, ""),
          subtitle: saved.customSubtitle || "Original Song · Custom",
          mood: "Original · Personal",
          durationLabel: "Original",
          tempoMs: 3600,
          chords: DREAM_PLAYLIST[0].chords,
          hasRainTexture: true,
          audioUrl: url,
          hasOriginalAudio: true,
          isCustomTrack: true,
          fileName: saved.fileName,
        });
      }

      setTracks(merged);
    }

    void hydrateTracks();

    return () => {
      cancelled = true;
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      objectUrlsRef.current = [];
    };
  }, []);

  // Initialize ambient engine
  useEffect(() => {
    const ambient = new AmbientDreamPlayer();
    ambientRef.current = ambient;
    return () => {
      ambient.stop();
      ambientRef.current = null;
    };
  }, []);

  // Sync volumes dynamically
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : songVolume;
    }
    if (ambientRef.current) {
      const targetAmbient =
        isMuted || !ambientEnabled
          ? 0
          : playingMode === "original"
            ? ambientLevel
            : songVolume * 0.45;
      ambientRef.current.setVolume(targetAmbient);
    }
  }, [songVolume, isMuted, ambientEnabled, ambientLevel, playingMode]);

  const stopAll = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    ambientRef.current?.stop();
    setIsPlaying(false);
  }, []);

  const playTrackItem = useCallback(
    async (track: PlaylistItem) => {
      setSelectedId(track.id);
      const audio = audioRef.current;
      const ambient = ambientRef.current;

      if (track.hasOriginalAudio && track.audioUrl && audio) {
        setPlayingMode("original");
        if (audio.src !== track.audioUrl) {
          audio.src = track.audioUrl;
          audio.currentTime = 0;
        }
        audio.volume = isMuted ? 0 : songVolume;
        try {
          await audio.play();
          setIsPlaying(true);
          if (ambient && ambientEnabled) {
            ambient.setVolume(isMuted ? 0 : ambientLevel);
            ambient.startAmbientBed(track.hasRainTexture ?? true);
          } else {
            ambient?.stop();
          }
          return;
        } catch {
          // Fall back to ambient synth if browser blocks or file fails
        }
      }

      // Fallback: peaceful ambient synth
      if (audio) {
        audio.pause();
      }
      setPlayingMode("synth");
      setCurrentTime(0);
      setDuration(0);
      if (ambient) {
        ambient.setVolume(isMuted ? 0 : songVolume * 0.45);
        ambient.start(track);
      }
      setIsPlaying(true);
    },
    [ambientEnabled, ambientLevel, isMuted, songVolume]
  );

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      stopAll();
    } else {
      void playTrackItem(currentTrack);
    }
  }, [currentTrack, isPlaying, playTrackItem, stopAll]);

  const stepTrack = useCallback(
    (delta: number) => {
      const idx = tracks.findIndex((t) => t.id === currentTrack.id);
      const nextIdx = (idx + delta + tracks.length) % tracks.length;
      void playTrackItem(tracks[nextIdx]);
    },
    [currentTrack.id, playTrackItem, tracks]
  );

  // Toggle slight ambient layer while original song is playing
  useEffect(() => {
    if (!isPlaying || playingMode !== "original") return;
    const ambient = ambientRef.current;
    if (!ambient) return;
    if (ambientEnabled) {
      ambient.setVolume(isMuted ? 0 : ambientLevel);
      ambient.startAmbientBed(currentTrack.hasRainTexture ?? true);
    } else {
      ambient.stop();
    }
  }, [
    ambientEnabled,
    ambientLevel,
    currentTrack.hasRainTexture,
    isMuted,
    isPlaying,
    playingMode,
  ]);

  // Attach MP3/Audio to an existing track
  async function handleAttachFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const targetId = attachTargetIdRef.current;
    e.target.value = "";
    if (!file || !targetId) return;

    await saveStoredAudioTrack({
      id: targetId,
      fileName: file.name,
      mimeType: file.type || "audio/mpeg",
      blob: file,
      updatedAt: Date.now(),
    });

    const url = URL.createObjectURL(file);
    objectUrlsRef.current.push(url);

    let updatedTrack: PlaylistItem | null = null;
    setTracks((prev) =>
      prev.map((item) => {
        if (item.id !== targetId) return item;
        updatedTrack = {
          ...item,
          audioUrl: url,
          hasOriginalAudio: true,
          fileName: file.name,
        };
        return updatedTrack;
      })
    );

    if (updatedTrack) {
      void playTrackItem(updatedTrack);
    }
  }

  // Add brand-new custom song(s) to Dream Place playlist
  async function handleAddCustomSong(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    const added: PlaylistItem[] = [];
    for (const file of files) {
      const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cleanTitle = file.name.replace(/\.[^/.]+$/, "");
      await saveStoredAudioTrack({
        id,
        fileName: file.name,
        mimeType: file.type || "audio/mpeg",
        blob: file,
        customTitle: cleanTitle,
        customSubtitle: "Original Song · Personal",
        updatedAt: Date.now(),
      });

      const url = URL.createObjectURL(file);
      objectUrlsRef.current.push(url);
      added.push({
        id,
        title: cleanTitle,
        subtitle: "Original Song · Personal",
        mood: "Original · Personal",
        durationLabel: "Original",
        tempoMs: 3600,
        chords: DREAM_PLAYLIST[0].chords,
        hasRainTexture: true,
        audioUrl: url,
        hasOriginalAudio: true,
        isCustomTrack: true,
        fileName: file.name,
      });
    }

    setTracks((prev) => [...prev, ...added]);
    if (added[0]) {
      void playTrackItem(added[0]);
    }
  }

  async function handleRemoveCustomAudio(track: PlaylistItem) {
    await deleteStoredAudioTrack(track.id);
    if (track.isCustomTrack) {
      setTracks((prev) => {
        const remaining = prev.filter((t) => t.id !== track.id);
        if (selectedId === track.id && remaining[0]) {
          setSelectedId(remaining[0].id);
        }
        return remaining;
      });
      if (selectedId === track.id) stopAll();
    } else {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === track.id
            ? { ...t, audioUrl: null, hasOriginalAudio: false, fileName: undefined }
            : t
        )
      );
      if (selectedId === track.id) stopAll();
    }
  }

  // Dynamic ambient particle & rain-streak canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", handleResize);

    const particles = Array.from({ length: 58 }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.8 + Math.random() * 2.1,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -0.15 - Math.random() * 0.45,
      red: i % 3 === 0,
      alpha: 0.15 + Math.random() * 0.45,
    }));

    const raindrops = Array.from({ length: 34 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 14 + Math.random() * 26,
      speed: 2.8 + Math.random() * 3.5,
      alpha: 0.06 + Math.random() * 0.12,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Floating red & white embers
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy * (isPlaying ? 1.45 : 1);
        if (p.y < -10) {
          p.y = height + 10;
          p.x = Math.random() * width;
        }
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.red
          ? `rgba(244, 63, 94, ${p.alpha})`
          : `rgba(255, 255, 255, ${p.alpha * 0.7})`;
        ctx.fill();
      }

      // Soft atmospheric rain streaks when ambient rain or Barsaat is active
      if (ambientEnabled && (currentTrack.hasRainTexture || isPlaying)) {
        for (const d of raindrops) {
          d.y += d.speed * (isPlaying ? 1.2 : 0.75);
          d.x -= 0.35;
          if (d.y > height + 30) {
            d.y = -30;
            d.x = Math.random() * width;
          }
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - 2.5, d.y + d.len);
          ctx.strokeStyle = `rgba(255, 255, 255, ${d.alpha})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
    };
  }, [ambientEnabled, currentTrack.hasRainTexture, isPlaying]);

  function handleViewportPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const nx = (e.clientX / window.innerWidth - 0.5) * 2; // -1..1
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    setTilt({
      rx: -ny * 4.5,
      ry: nx * 5.5,
      px: nx * 24,
      py: ny * 18,
    });

    if (cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      setGlassSpot({ x, y });
    }
  }

  function handleViewportPointerLeave() {
    setTilt({ rx: 0, ry: 0, px: 0, py: 0 });
  }

  const clock = now ? getIstClockState(now) : null;
  const activeIndex = Math.max(
    0,
    tracks.findIndex((t) => t.id === currentTrack.id)
  );

  return (
    <div
      onPointerMove={handleViewportPointerMove}
      onPointerLeave={handleViewportPointerLeave}
      className="relative min-h-screen w-full overflow-hidden bg-[#040406] text-white selection:bg-rose-500/40 selection:text-white"
    >
      {/* Hidden native audio element for original songs + file pickers */}
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onEnded={() => stepTrack(1)}
      />
      <input
        ref={attachInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={handleAttachFile}
      />
      <input
        ref={addSongInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={handleAddCustomSong}
      />

      {/* Deep Parallax Black, White & Red Atmospheric Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -left-36 -top-36 h-[40rem] w-[40rem] rounded-full bg-rose-600/25 blur-[150px] transition-transform duration-300 ease-out"
          style={{
            transform: `translate3d(${tilt.px * -1.2}px, ${tilt.py * -1.2}px, 0)`,
          }}
        />
        <div
          className="absolute -bottom-44 right-[-12%] h-[44rem] w-[44rem] rounded-full bg-red-600/20 blur-[160px] transition-transform duration-300 ease-out"
          style={{
            transform: `translate3d(${tilt.px * 1.4}px, ${tilt.py * 1.4}px, 0)`,
          }}
        />
        <div
          className="absolute left-1/2 top-1/3 h-96 w-96 -translate-x-1/2 rounded-full bg-white/[0.05] blur-[130px] transition-transform duration-300 ease-out"
          style={{
            transform: `translate3d(calc(-50% + ${tilt.px * 0.6}px), ${tilt.py * 0.6}px, 0)`,
          }}
        />
      </div>

      {/* Live Animated Particle & Rain Canvas */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 z-[1] opacity-90"
      />

      {/* Main Content */}
      <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col justify-between px-6 py-7 sm:px-10 sm:py-9 lg:px-14 lg:py-11">
        {/* Top Liquid Glass Status Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/20 bg-white/[0.06] px-4 py-2 shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-2xl">
            <span className="h-2 w-2 animate-ping rounded-full bg-rose-500 opacity-75" />
            <span className="-ml-4 h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.95)]" />
            <span className="text-xs font-semibold uppercase tracking-[0.24em] text-white/90">
              Dream Place
            </span>
          </div>

          <div className="flex items-center gap-3 rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs text-white/75 shadow-[inset_0_1px_1px_rgba(255,255,255,0.28)] backdrop-blur-2xl">
            <span>{clock ? clock.dateString : "Asia/Kolkata"}</span>
            <span className="h-1 w-1 rounded-full bg-rose-500" />
            <span className="font-semibold tabular-nums text-white">
              {clock ? clock.timeString : "IST"}
            </span>
          </div>
        </header>

        {/* Hero Split with 3D Perspective */}
        <section
          className="my-auto grid grid-cols-1 items-center gap-10 py-8 lg:grid-cols-12 lg:gap-12"
          style={{ perspective: "1400px" }}
        >
          {/* Left Hero Typography with Large Font & 3D Depth */}
          <div
            className="lg:col-span-7 space-y-7 transition-transform duration-200 ease-out"
            style={{
              transform: `rotateX(${tilt.rx * 0.45}deg) rotateY(${tilt.ry * 0.45}deg) translateZ(18px)`,
              transformStyle: "preserve-3d",
            }}
          >
            <div className="space-y-4">
              <p className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.28em] text-rose-400 drop-shadow-[0_0_14px_rgba(244,63,94,0.5)]">
                <Sparkles className="h-4 w-4 animate-pulse" />
                {clock ? clock.greeting : "Welcome"}
              </p>

              {/* Massive 3D Layered Display Title */}
              <div className="relative select-none">
                <h1
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-2 text-6xl font-bold tracking-[-0.055em] text-rose-600/25 blur-[2px] sm:text-8xl lg:text-[7.25rem] xl:text-[8.25rem] lg:leading-[0.92]"
                >
                  DuoLedger
                </h1>
                <h1 className="relative text-6xl font-bold tracking-[-0.055em] sm:text-8xl lg:text-[7.25rem] xl:text-[8.25rem] lg:leading-[0.92] [text-shadow:0_14px_38px_rgba(0,0,0,0.85)]">
                  <span className="bg-gradient-to-b from-white via-white to-white/65 bg-clip-text text-transparent">
                    Duo
                  </span>
                  <span className="bg-gradient-to-b from-rose-400 via-rose-500 to-red-600 bg-clip-text text-transparent drop-shadow-[0_0_32px_rgba(244,63,94,0.45)]">
                    Ledger
                  </span>
                </h1>
              </div>

              {/* Medium-Large User Identity Glass Pill */}
              <div className="inline-flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.05] px-5 py-2.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.3),0_16px_36px_rgba(0,0,0,0.5)] backdrop-blur-2xl">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" />
                <p className="text-xl font-medium tracking-tight text-white sm:text-2xl">
                  {userDisplayName}
                </p>
              </div>

              <p className="max-w-lg text-sm leading-relaxed text-white/65 sm:text-base">
                Step into calm before the numbers. Play your original songs
                layered with a soft ambient atmosphere, then enter your private
                &amp; shared workspace.
              </p>
            </div>

            {/* Liquid Glass Action Buttons */}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                href={destinationHref}
                className="group relative inline-flex items-center gap-3 overflow-hidden rounded-full border border-white/40 bg-white px-8 py-4 text-sm font-semibold tracking-wide text-black shadow-[0_14px_45px_rgba(244,63,94,0.35),inset_0_1px_1px_rgba(255,255,255,0.9)] transition-all duration-300 hover:scale-[1.03] hover:border-rose-400 hover:bg-rose-500 hover:text-white active:scale-[0.98]"
              >
                <span>{destinationLabel}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1.5" />
              </Link>

              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center gap-2.5 rounded-full border border-white/20 bg-white/[0.07] px-6 py-4 text-sm font-medium text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.32),0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-all duration-300 hover:scale-[1.02] hover:border-rose-500/60 hover:bg-white/[0.12]"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-4 w-4 text-rose-400" />
                    <span>Playing · {currentTrack.title}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 text-rose-400" />
                    <span>Play {currentTrack.title}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Side: 3D Liquid Glass Music Playlist */}
          <div
            ref={cardRef}
            className="lg:col-span-5 transition-transform duration-200 ease-out"
            style={{
              transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(28px)`,
              transformStyle: "preserve-3d",
            }}
          >
            <div className="relative overflow-hidden rounded-[2.25rem] border border-white/20 bg-white/[0.06] p-6 shadow-[0_32px_90px_rgba(0,0,0,0.75),inset_0_1px_1.5px_rgba(255,255,255,0.42),inset_0_-1px_1px_rgba(0,0,0,0.45)] backdrop-blur-[42px] sm:p-7">
              {/* Dynamic Liquid Glass Cursor Specular Sheen */}
              <div
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                style={{
                  background: `radial-gradient(420px circle at ${glassSpot.x}% ${glassSpot.y}%, rgba(255,255,255,0.16), rgba(244,63,94,0.09) 38%, transparent 72%)`,
                }}
              />
              {/* Top Specular Rim Highlight */}
              <div className="pointer-events-none absolute inset-x-8 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-white/75 to-transparent" />
              <div className="pointer-events-none absolute inset-x-12 top-0 h-8 bg-rose-500/20 blur-xl" />

              {/* Now Playing Header */}
              <div className="relative flex items-start justify-between gap-4 border-b border-white/15 pb-5">
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-rose-400/40 bg-gradient-to-br from-rose-500/30 to-black/60 text-rose-300 shadow-[0_8px_24px_rgba(244,63,94,0.3),inset_0_1px_1px_rgba(255,255,255,0.35)] ${
                      isPlaying ? "animate-[spin_9s_linear_infinite]" : ""
                    }`}
                  >
                    <Disc3 className="h-7 w-7" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-rose-400">
                        {isPlaying
                          ? playingMode === "original"
                            ? "Original + Ambient"
                            : "Ambient Soundscape"
                          : "Ready to Play"}
                      </span>
                    </div>
                    <h2 className="mt-0.5 truncate text-2xl font-semibold tracking-tight text-white">
                      {currentTrack.title}
                    </h2>
                    <p className="truncate text-xs text-white/60">
                      {currentTrack.fileName || currentTrack.subtitle}
                    </p>
                  </div>
                </div>

                {/* Transport Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => stepTrack(-1)}
                    aria-label="Previous track"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 transition hover:bg-white/15 hover:text-white"
                  >
                    <SkipBack className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? "Pause music" : "Play music"}
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-rose-300/50 bg-gradient-to-b from-rose-400 to-rose-600 text-white shadow-[0_0_28px_rgba(244,63,94,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] transition-transform duration-200 hover:scale-105 active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause className="h-5 w-5" />
                    ) : (
                      <Play className="ml-0.5 h-5 w-5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTrack(1)}
                    aria-label="Next track"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 transition hover:bg-white/15 hover:text-white"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Dynamic Spectrum Bars + Song Scrubber */}
              <div className="relative mt-4 space-y-2.5">
                <div className="flex h-7 items-end justify-between gap-1 px-1">
                  {Array.from({ length: 24 }).map((_, i) => {
                    const heightPct = isPlaying
                      ? 25 + ((Math.sin(i * 0.9 + (now?.getSeconds() ?? 0)) + 1) * 37)
                      : 18 + (i % 4) * 7;
                    return (
                      <span
                        key={i}
                        className="w-1 rounded-full bg-gradient-to-t from-rose-600 via-rose-400 to-white transition-all duration-300"
                        style={{
                          height: `${heightPct}%`,
                          opacity: isPlaying ? 0.9 : 0.3,
                        }}
                      />
                    );
                  })}
                </div>

                {playingMode === "original" && duration > 0 && (
                  <div className="flex items-center gap-2.5 text-[11px] tabular-nums text-white/60">
                    <span className="w-8">{formatTime(currentTime)}</span>
                    <input
                      type="range"
                      min={0}
                      max={duration}
                      step={0.5}
                      value={currentTime}
                      onChange={(e) => {
                        const next = Number.parseFloat(e.target.value);
                        setCurrentTime(next);
                        if (audioRef.current) audioRef.current.currentTime = next;
                      }}
                      aria-label="Seek track"
                      className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-rose-500"
                    />
                    <span className="w-8 text-right">{formatTime(duration)}</span>
                  </div>
                )}
              </div>

              {/* Track List with Liquid Glass Active Pill */}
              <div className="relative mt-4 max-h-60 space-y-2 overflow-y-auto pr-1">
                {tracks.map((track, idx) => {
                  const active = idx === activeIndex;
                  return (
                    <div
                      key={track.id}
                      className={`group relative flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 transition-all duration-300 ${
                        active
                          ? "border-rose-400/50 bg-white/[0.12] shadow-[0_8px_28px_rgba(244,63,94,0.18),inset_0_1px_1px_rgba(255,255,255,0.35)]"
                          : "border-white/[0.08] bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.08]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void playTrackItem(track)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={`text-xs font-mono ${
                            active ? "text-rose-400" : "text-white/40"
                          }`}
                        >
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-medium text-white">
                              {track.title}
                            </p>
                            {track.hasOriginalAudio && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-medium text-rose-300">
                                <Music2 className="h-2.5 w-2.5" />
                                MP3
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-white/55">
                            {track.mood}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            attachTargetIdRef.current = track.id;
                            attachInputRef.current?.click();
                          }}
                          title="Attach original MP3/Audio file for this song"
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/80 transition hover:border-rose-400/50 hover:bg-white/15 hover:text-white"
                        >
                          <Upload className="h-3 w-3 text-rose-400" />
                          <span>{track.hasOriginalAudio ? "Replace" : "Add MP3"}</span>
                        </button>

                        {(track.isCustomTrack || track.fileName) && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveCustomAudio(track)}
                            title="Remove attached audio"
                            className="rounded-full p-1.5 text-white/50 transition hover:bg-rose-500/20 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Add Extra Songs + Slight Ambient Layer + Volume */}
              <div className="relative mt-4 space-y-3 border-t border-white/15 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => addSongInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)] transition hover:border-rose-400/50 hover:bg-white/15"
                  >
                    <Plus className="h-3.5 w-3.5 text-rose-400" />
                    <span>Add Original Song</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAmbientEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      ambientEnabled
                        ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                        : "border-white/15 bg-white/[0.05] text-white/60"
                    }`}
                  >
                    <CloudRain className="h-3.5 w-3.5" />
                    <span>
                      Slight Ambient {ambientEnabled ? "On" : "Off"}
                    </span>
                  </button>
                </div>

                {/* Song Volume */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    aria-label={isMuted ? "Unmute sound" : "Mute sound"}
                    className="rounded-full p-1.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    {isMuted || songVolume === 0 ? (
                      <VolumeX className="h-4 w-4 text-rose-400" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-white/85" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={isMuted ? 0 : songVolume}
                    onChange={(e) => {
                      const next = Number.parseFloat(e.target.value);
                      setIsMuted(false);
                      setSongVolume(next);
                    }}
                    aria-label="Song volume"
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-rose-500"
                  />
                  <span className="w-9 text-right text-xs tabular-nums text-white/65">
                    {Math.round((isMuted ? 0 : songVolume) * 100)}%
                  </span>
                </div>

                {/* Subtle Ambient Mix Level when enabled */}
                {ambientEnabled && (
                  <div className="flex items-center gap-3 text-[11px] text-white/55">
                    <span className="w-16 shrink-0">Ambient</span>
                    <input
                      type="range"
                      min={0.04}
                      max={0.35}
                      step={0.01}
                      value={ambientLevel}
                      onChange={(e) =>
                        setAmbientLevel(Number.parseFloat(e.target.value))
                      }
                      aria-label="Ambient background level"
                      className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-rose-400"
                    />
                    <span className="w-9 text-right tabular-nums">
                      {Math.round(ambientLevel * 100)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
          <span>Private &amp; Shared Ledger · INR (₹)</span>
          <span>
            Attach your MP3s once — they stay saved in your browser with slight
            ambient rain
          </span>
        </footer>
      </main>
    </div>
  );
}
