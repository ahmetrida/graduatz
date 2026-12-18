import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ResultConfig } from "../domain/result/config";
import type { snapshot } from "../domain/target/plan";
import type { SemesterResult } from "../domain/result/evaluate";
import { mascotPortraits } from "./assets";
import type { Pet } from "./settings";

type Clip = "welcome" | "idle" | "thinking";
type Pose = "neutral" | "celebrating" | "satisfied" | "concerned" | "error";
export type Behaviour = { home?: boolean; pose?: Pose; thinking?: boolean };

export const CompanionSettings = createContext({ enabled: false, sound: false, view: "" });

// URL references only. The browser requests the selected pose or clip on use.
const media = import.meta.glob<string>([
  "../../Mascots/*/Animations/WebM/*.webm", "../../Mascots/*/Sounds/*.ogg",
  "../../Mascots/*/Static/*-{celebrating,satisfied,concerned,error}.webp",
], { eager: true, import: "default", query: "?url&no-inline" });

function asset(pet: Pet, name: string, folder: string, extension: string) {
  const owner = pet[0]!.toUpperCase() + pet.slice(1);
  return media["../../Mascots/" + owner + "/" + folder + "/" + pet + "-" + name + "." + extension];
}

export function reaction(result: SemesterResult, source?: ResultConfig["source"]): Pose {
  if (result.status === "fail") return "concerned";
  if (result.status !== "pass" || result.maximum <= 0) return "neutral";
  const obtained = Math.round(result.obtained * 100);
  const maximum = Math.round(result.maximum * 100);
  if (source === "verified" && !result.provisional && obtained * 4 >= maximum * 3) return "celebrating";
  return obtained * 10 > maximum * 4 && obtained * 2 < maximum ? "satisfied" : "neutral";
}

export function targetReaction(plan: ReturnType<typeof snapshot>): Pose {
  if (!plan) return "neutral";
  if (plan.previousFailures.length || plan.result.status === "fail") return "concerned";
  if (plan.met && plan.gpa > plan.goal.value) return "celebrating";
  return reaction(plan.result);
}

export function Portrait({ pet, pose, hero = false }: { pet: Pet; pose: Pose; hero?: boolean }) {
  const fallback = mascotPortraits[pet].src;
  const src = pose === "neutral" ? fallback : asset(pet, pose, "Static", "webp") ?? fallback;
  return <img key={src} src={src} alt="" decoding="async" data-pose={pose}
    width={hero ? 320 : 128} height={hero ? 400 : 160} className={hero ? "preview-mascot" : undefined}
    fetchPriority={hero ? "high" : "auto"} onError={e => {
      const img = e.currentTarget;
      if (img.getAttribute("src") === fallback) img.style.visibility = "hidden";
      else img.src = fallback;
    }} />;
}

let greeted = false;
function firstVisit() {
  if (greeted) return false;
  greeted = true;
  try {
    if (sessionStorage.getItem("graduatz-welcome")) return false;
    sessionStorage.setItem("graduatz-welcome", "1");
  } catch { /* Use the document lifetime when session storage is disabled. */ }
  return true;
}

export function Companion({ pet, behaviour }: { pet: Pet; behaviour: Behaviour }) {
  const { enabled, view, sound } = useContext(CompanionSettings);
  const { home, thinking, pose = "neutral" } = behaviour;
  const [clip, setClip] = useState<Clip | null>(null);
  const wasBusy = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  function silence() {
    audio.current?.pause();
    audio.current = null;
  }

  useLayoutEffect(() => {
    if (!sound || !enabled) silence();
  }, [sound, enabled]);

  useEffect(() => {
    if (!enabled) {
      queueMicrotask(() => setClip(null));
      return;
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    let active = true;
    function allowed() {
      return !document.hidden && !reduced.matches && pose !== "error";
    }
    function arm() {
      clearTimeout(timer);
      if (allowed() && !thinking) timer = window.setTimeout(() => {
        if (allowed() && active) setClip(previous => previous ?? "idle");
      }, 25000);
    }
    function activity() {
      setClip(previous => previous === "idle" ? null : previous);
      arm();
    }
    function cancel() {
      silence();
      setClip(null);
      arm();
    }
    const events = ["pointerdown", "pointermove", "keydown", "input", "scroll"] as const;
    for (const event of events) document.addEventListener(event, activity, { passive: true, capture: true });
    document.addEventListener("visibilitychange", cancel);
    window.addEventListener("pagehide", cancel);
    reduced.addEventListener("change", cancel);
    // Strict Mode can mount and immediately dispose the first effect.
    queueMicrotask(() => {
      if (!active) return;
      const welcome = home && firstVisit();
      const started = thinking && !wasBusy.current;
      wasBusy.current = !!thinking;
      setClip(!allowed() ? null : started ? "thinking" : welcome ? "welcome" : null);
      arm();
    });
    return () => {
      active = false;
      clearTimeout(timer);
      for (const event of events) document.removeEventListener(event, activity, true);
      document.removeEventListener("visibilitychange", cancel);
      window.removeEventListener("pagehide", cancel);
      reduced.removeEventListener("change", cancel);
      silence();
    };
  }, [enabled, view, home, thinking, pose, pet]);

  const name = enabled && pose !== "error" && (clip !== "thinking" || thinking) ? clip : null;
  const url = name && asset(pet, name, "Animations/WebM", "webm");
  if (!name || !url) return <Portrait hero pet={pet} pose={pose} />;
  return <Playback key={url} url={url} name={name} pet={pet}
    finish={() => { silence(); setClip(null); }}
    playSound={video => {
      if (!sound || audio.current || document.hidden || !video.isConnected || video.paused) return;
      const track = asset(pet, name, "Sounds", "ogg");
      if (!track) return;
      const player = new Audio(track);
      audio.current = player;
      player.currentTime = video.currentTime;
      void player.play().catch(() => { /* A blocked sound must never be replayed automatically. */ });
    }} />;
}

function Playback({ url, name, pet, finish, playSound }: {
  url: string; name: Clip; pet: Pet; finish: () => void; playSound: (video: HTMLVideoElement) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useLayoutEffect(() => {
    const video = ref.current!;
    let active = true;
    const timer = window.setTimeout(() => { if (active) finish(); }, 15000);
    void video.play().catch(() => { if (active) finish(); });
    return () => { active = false; clearTimeout(timer); video.pause(); };
  }, []);
  return <video className="preview-mascot" data-clip={name} aria-hidden="true" muted playsInline
    ref={ref} src={url} disablePictureInPicture poster={mascotPortraits[pet].src}
    onEnded={finish} onError={finish} onPlaying={e => playSound(e.currentTarget)} />;
}
