"use client";

import Image from "next/image";
import { createContext, useContext, useState } from "react";

import {
  GROW,
  HERO,
  HERO_VIDEO,
  HOW,
  LINKS,
  MADE,
  PHOTO_SLOTS,
  ROLES,
  SAFETY,
  SCHOOLS,
} from "../components/site/content";

/* ------------------------------------------------------------------ */
/* The choices                                                          */
/* ------------------------------------------------------------------ */

type Choice = { name: string; line: string };
type Section = "hero" | "fonts" | "colors" | "roles" | "how" | "grow" | "made" | "schools" | "footer";

const CHOICES: Record<Section, { title: string; options: [Choice, Choice, Choice] }> = {
  hero: {
    title: "Hero",
    options: [
      { name: "Full frame", line: "The video fills the screen; the words sit low on the left, like a movie still." },
      { name: "Split screen", line: "Words on one side, the video in a tall frame on the other." },
      { name: "Contact sheet", line: "A grid of six looping clips and photos behind a big headline." },
    ],
  },
  fonts: {
    title: "Headline fonts",
    options: [
      { name: "Flyer", line: "Instrument Serif italic, huge. Same as the campus flyers." },
      { name: "Editorial", line: "Upright serif, with the last word in italic for a magazine feel." },
      { name: "Date stamp", line: "Upright serif, with big digicam date stamps leading every section." },
    ],
  },
  colors: {
    title: "Colors",
    options: [
      { name: "Studio", line: "Day only: lavender, powder blue, blush and cream all the way down." },
      { name: "After hours", line: "Night only: navy rooms and moonlight blue everywhere." },
      { name: "Day for night", line: "Pastel day, with the hero and For schools at night." },
    ],
  },
  roles: {
    title: "Roles strip",
    options: [
      { name: "Ticker", line: "A slow row of pastel pills." },
      { name: "Billboard", line: "The roles as one giant line of italic serif, scrolling." },
      { name: "Tags", line: "Two rows of mono stamps drifting in opposite directions." },
    ],
  },
  how: {
    title: "How it works",
    options: [
      { name: "Polaroids", line: "Three prints, each with a photo and a step written underneath." },
      { name: "Big numbers", line: "Giant italic 1, 2, 3 with the steps beside them. No photos." },
      { name: "Film strip", line: "The three steps as frames on a strip of film." },
    ],
  },
  grow: {
    title: "Grow your portfolio",
    options: [
      { name: "Mood board", line: "Photos of different sizes pinned together, idea under each." },
      { name: "Swatches", line: "Pastel color cards, each a photo and one idea." },
      { name: "Index", line: "A numbered list of ideas, one photo beside it." },
    ],
  },
  made: {
    title: "Made on Melange",
    options: [
      { name: "Prints", line: "A row of tilted prints, like photos on a fridge." },
      { name: "Contact sheet", line: "A tidy grid with frame numbers, like film proofs." },
      { name: "Gallery wall", line: "One big piece and three small ones." },
    ],
  },
  schools: {
    title: "For schools",
    options: [
      { name: "Moonlight", line: "A full-bleed night photo with the words over it." },
      { name: "Letter", line: "Words on the left, a photo framed on the right." },
      { name: "Marquee", line: "Huge centered type on navy, stamps in the corners." },
    ],
  },
  footer: {
    title: "Footer",
    options: [
      { name: "Sign-off", line: "A giant melange wordmark across the bottom." },
      { name: "End credits", line: "Centered, like the end of a movie." },
      { name: "Sticker", line: "A lavender band with the links as pills." },
    ],
  },
};

type Picks = Record<Section, 0 | 1 | 2>;
const START: Picks = { hero: 0, fonts: 0, colors: 2, roles: 0, how: 0, grow: 0, made: 0, schools: 0, footer: 0 };

/* ------------------------------------------------------------------ */
/* Shared pieces                                                        */
/* ------------------------------------------------------------------ */

type Ctx = {
  picks: Picks;
  files: Set<string>;
  photo: Record<string, number>;
  setPhoto: (slot: string, n: number) => void;
};
const Board = createContext<Ctx | null>(null);
const useBoard = () => useContext(Board)!;

/** Which mood a section paints in, given the color choice and the section's own default. */
function useMood(nightByDefault: boolean) {
  const { picks } = useBoard();
  if (picks.colors === 0) return "day";
  if (picks.colors === 1) return "night";
  return nightByDefault ? "night" : "day";
}

function Switcher({ section }: { section: Section }) {
  const { picks } = useBoard();
  const set = useContext(SetPick);
  const c = CHOICES[section];
  const cur = c.options[picks[section]];
  return (
    <div className="switcher" role="group" aria-label={`${c.title} options`}>
      <span className="stamp" style={{ color: "var(--ink)" }}>
        {c.title}
      </span>
      {c.options.map((o, i) => (
        <button key={o.name} type="button" aria-pressed={picks[section] === i} onClick={() => set(section, i as 0 | 1 | 2)}>
          {o.name}
        </button>
      ))}
      <span className="min-w-0 flex-1 basis-full text-[0.8rem] sm:basis-auto">{cur.line}</span>
    </div>
  );
}
const SetPick = createContext<(s: Section, i: 0 | 1 | 2) => void>(() => {});

function Label({ children }: { children: React.ReactNode }) {
  const { picks } = useBoard();
  if (picks.fonts === 2) {
    return (
      <p className="stamp" style={{ fontSize: "0.95rem" }}>
        <span aria-hidden>&apos;86 06 14 · </span>
        {children}
      </p>
    );
  }
  return <p className="stamp">{children}</p>;
}

function Headline({ text, size = "lg", as: Tag = "h2" }: { text: string; size?: "xl" | "lg"; as?: "h1" | "h2" }) {
  const { picks } = useBoard();
  const cls =
    size === "xl"
      ? "serif text-[3.2rem] leading-[0.92] sm:text-[5.5rem] lg:text-[7rem]"
      : "serif text-[2.6rem] leading-[0.95] sm:text-[4rem] lg:text-[4.8rem]";
  if (picks.fonts === 0) return <Tag className={`${cls} italic`}>{text}</Tag>;
  const words = text.split(" ");
  const last = words.pop();
  if (picks.fonts === 1) {
    return (
      <Tag className={`${cls} tracking-[-0.01em]`}>
        {words.join(" ")} <em className="italic">{last}</em>
      </Tag>
    );
  }
  return <Tag className={`${cls} tracking-[-0.02em]`}>{text}</Tag>;
}

/** A photo slot: the picked file if it's in public/brand/, otherwise a labeled frame. */
function Photo({
  slot,
  className = "",
  rounded = "rounded-[4px]",
  wash,
}: {
  slot: string;
  className?: string;
  rounded?: string;
  /** A see-through color over the photo so words on top stay readable. */
  wash?: string;
}) {
  const { files, photo, setPhoto } = useBoard();
  const s = PHOTO_SLOTS[slot];
  const n = photo[slot] ?? 1;
  const file = `${slot}-${n}.jpg`;
  const has = files.has(file);
  return (
    <div className={`grain ${rounded} ${className}`}>
      {has ? (
        <Image src={`/brand/${file}`} alt={s.what} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" />
      ) : (
        <div className="slot-empty absolute inset-0">
          <span className="stamp" style={{ color: "inherit" }}>
            Photo · {slot} · option {n}
          </span>
          <span className="text-[0.8rem] leading-snug">{s.what}</span>
          <span className="mono text-[0.7rem] opacity-80">search: {s.search}</span>
        </div>
      )}
      {wash ? <div className="absolute inset-0 z-[1]" style={{ background: wash }} aria-hidden /> : null}
      <div className="absolute right-2 top-2 z-10 flex gap-1" role="group" aria-label={`Photo options for ${slot}`}>
        {[1, 2, 3].map((i) => (
          <button
            key={i}
            type="button"
            aria-pressed={n === i}
            onClick={() => setPhoto(slot, i)}
            className={`h-7 w-7 rounded-full border text-xs font-semibold ${
              n === i ? "border-[var(--cream)] bg-[var(--ink)] text-[var(--cream)]" : "border-[var(--ink)] bg-[var(--cream)] text-[var(--ink)]"
            }`}
          >
            {i}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The hero video: a picked stock loop if it's in public/brand/, otherwise a labeled stand-in. */
function HeroVideo({ className = "", wash }: { className?: string; wash?: string }) {
  const { files, photo, setPhoto } = useBoard();
  const n = photo["hero-video"] ?? 1;
  const file = HERO_VIDEO.files[n - 1];
  const poster = files.has(`hero-poster-${n}.jpg`) ? `/brand/hero-poster-${n}.jpg` : undefined;
  return (
    <div className={`grain ${className}`}>
      {files.has(file) ? (
        <video
          className="absolute inset-0 h-full w-full object-cover"
          src={`/brand/${file}`}
          poster={poster}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden
        />
      ) : (
        <div className="slot-empty absolute inset-0 z-[3]" style={{ justifyContent: "flex-start", paddingTop: "4.5rem", background: "transparent" }}>
          <span className="stamp" style={{ color: "inherit" }}>
            {HERO_VIDEO.label}
          </span>
          <span className="mono text-[0.7rem] opacity-80">
            option {n}: search &ldquo;{HERO_VIDEO.searches[n - 1]}&rdquo; · drop in public/brand/{file}
          </span>
        </div>
      )}
      {wash ? <div className="absolute inset-0 z-[1]" style={{ background: wash }} aria-hidden /> : null}
      <div className="absolute right-3 top-14 z-10 flex gap-1" role="group" aria-label="Hero video options">
        {[1, 2, 3].map((i) => (
          <button
            key={i}
            type="button"
            aria-pressed={n === i}
            onClick={() => setPhoto("hero-video", i)}
            className={`h-7 w-7 rounded-full border text-xs font-semibold ${
              n === i ? "border-[var(--cream)] bg-[var(--ink)] text-[var(--cream)]" : "border-[var(--ink)] bg-[var(--cream)] text-[var(--ink)]"
            }`}
          >
            {i}
          </button>
        ))}
      </div>
    </div>
  );
}

const wrap = "mx-auto w-full max-w-6xl px-4 sm:px-8";

/* ------------------------------------------------------------------ */
/* Sections                                                             */
/* ------------------------------------------------------------------ */

function Nav() {
  return (
    <nav className="flex items-center justify-between gap-4 py-4" aria-label="Main">
      <a href="#top" className="serif text-[1.9rem] italic leading-none">
        melange
      </a>
      <div className="flex items-center gap-4 text-sm font-medium sm:gap-6">
        <a href="#how" className="hidden md:inline">How it works</a>
        <a href="#projects" className="hidden md:inline">Projects</a>
        <a href="#schools" className="hidden md:inline">For schools</a>
        <a href="/app" className="hidden sm:inline">Sign in</a>
        <a href={LINKS.appStore} className="btn" style={{ minHeight: 40, padding: "0 1rem" }}>
          Get the app
        </a>
      </div>
    </nav>
  );
}

function HeroButtons() {
  return (
    <div className="mt-8 flex flex-col gap-3 sm:flex-row">
      <a href={LINKS.appStore} className="btn">Get the app</a>
      <a href={LINKS.getMatched} className="btn btn-ghost">Get matched</a>
    </div>
  );
}

function Hero() {
  const { picks } = useBoard();
  const mood = useMood(true);
  const v = picks.hero;
  if (v === 0) {
    return (
      <header id="top" className={`${mood} relative min-h-[100svh]`}>
        {/* A wash so the words stay readable over any clip. */}
        <HeroVideo className="absolute inset-0" wash={mood === "night" ? "rgba(20,26,51,.55)" : "rgba(217,209,238,.6)"} />
        {/* Clicks pass through the empty space to the video's option buttons. */}
        <div className={`${wrap} pointer-events-none relative z-[4] flex min-h-[100svh] flex-col [&>*]:pointer-events-auto`}>
          <Nav />
          <div className="mt-auto max-w-3xl pb-14 sm:pb-20">
            <Label>{HERO.label}</Label>
            <div className="mt-4">
              <Headline text={HERO.headline} size="xl" as="h1" />
            </div>
            <p className="soft mt-5 max-w-xl text-lg leading-relaxed">{HERO.line}</p>
            <HeroButtons />
          </div>
        </div>
      </header>
    );
  }
  if (v === 1) {
    return (
      <header id="top" className={mood}>
        <div className={wrap}>
          <Nav />
          <div className="grid items-center gap-10 pb-16 pt-6 md:grid-cols-[1.1fr_1fr] md:pb-24">
            <div>
              <Label>{HERO.label}</Label>
              <div className="mt-4">
                <Headline text={HERO.headline} size="xl" as="h1" />
              </div>
              <p className="soft mt-5 max-w-lg text-lg leading-relaxed">{HERO.line}</p>
              <HeroButtons />
            </div>
            <HeroVideo className="relative aspect-[4/5] w-full rounded-[4px]" />
          </div>
        </div>
      </header>
    );
  }
  return (
    <header id="top" className={`${mood} relative`}>
      <div className={`${wrap} relative z-[4]`}>
        <Nav />
      </div>
      <div className={`${wrap} relative pb-16 pt-4`}>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <HeroVideo className="relative col-span-2 row-span-2 aspect-square rounded-[4px]" />
          <Photo slot="idea-shoot" className="relative aspect-square" />
          <Photo slot="how-2" className="relative aspect-square" />
          <Photo slot="idea-cover" className="relative aspect-square" />
          <Photo slot="how-1" className="relative aspect-square" />
          <Photo slot="idea-zine" className="relative aspect-square" />
        </div>
        <div className="relative z-[5] -mt-24 max-w-3xl px-1 sm:-mt-40">
          <div className="inline-block p-4 sm:p-6" style={{ background: "var(--bg)" }}>
            <Label>{HERO.label}</Label>
            <div className="mt-3">
              <Headline text={HERO.headline} size="xl" as="h1" />
            </div>
            <p className="soft mt-4 max-w-xl text-lg leading-relaxed">{HERO.line}</p>
            <HeroButtons />
          </div>
        </div>
      </div>
    </header>
  );
}

const PASTELS = ["var(--powder)", "var(--blush)", "var(--sage)", "var(--cream)"];

function Roles() {
  const { picks } = useBoard();
  const mood = useMood(false);
  const doubled = [...ROLES, ...ROLES];
  const v = picks.roles;
  return (
    <section aria-label="What people make on Melange" className={`${mood} overflow-hidden border-y py-6`} style={{ borderColor: "var(--rule)" }}>
      {v === 0 ? (
        <ul className="marquee gap-3" style={{ ["--speed" as string]: "60s" }}>
          {doubled.map((r, i) => (
            <li
              key={i}
              aria-hidden={i >= ROLES.length}
              className="whitespace-nowrap rounded-full border px-5 py-2.5 text-[0.95rem] font-medium"
              style={{ background: PASTELS[i % 4], color: "var(--ink)", borderColor: "color-mix(in srgb, var(--ink) 25%, transparent)" }}
            >
              {r}
            </li>
          ))}
        </ul>
      ) : v === 1 ? (
        <ul className="marquee items-baseline gap-8" style={{ ["--speed" as string]: "90s" }}>
          {doubled.map((r, i) => (
            <li key={i} aria-hidden={i >= ROLES.length} className="serif whitespace-nowrap text-5xl italic sm:text-7xl">
              {r}
              <span className="soft ml-8 not-italic" aria-hidden>
                /
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3">
          {[0, 1].map((row) => (
            <ul key={row} className={`marquee gap-6 ${row ? "reverse" : ""}`} style={{ ["--speed" as string]: "70s" }}>
              {(row ? [...doubled].reverse() : doubled).map((r, i) => (
                <li key={i} aria-hidden={row === 1 || i >= ROLES.length} className="stamp whitespace-nowrap text-[0.9rem]">
                  [ {r} ]
                </li>
              ))}
            </ul>
          ))}
        </div>
      )}
    </section>
  );
}

function SectionHead({ label, headline, line }: { label: string; headline: string; line?: string }) {
  return (
    <div className="max-w-3xl">
      <Label>{label}</Label>
      <div className="mt-3">
        <Headline text={headline} />
      </div>
      {line ? <p className="soft mt-4 max-w-xl text-lg leading-relaxed">{line}</p> : null}
    </div>
  );
}

function How() {
  const { picks } = useBoard();
  const mood = useMood(false);
  const v = picks.how;
  return (
    <section id="how" className={`${mood === "day" ? "day-powder" : "night"} scroll-mt-4 py-20 sm:py-28`}>
      <div className={wrap}>
        <SectionHead label={HOW.label} headline={HOW.headline} />
        {v === 0 ? (
          <ol className="mt-12 grid gap-8 sm:grid-cols-3 sm:gap-6">
            {HOW.steps.map((s, i) => (
              <li key={s} className="p-3 pb-5 shadow-sm" style={{ background: "var(--cream)", color: "var(--ink)", transform: `rotate(${[-1.5, 1, -0.5][i]}deg)` }}>
                <Photo slot={`how-${i + 1}`} className="relative aspect-[4/5]" rounded="rounded-none" />
                <p className="serif mt-4 text-[1.6rem] italic leading-tight">{s}</p>
              </li>
            ))}
          </ol>
        ) : v === 1 ? (
          <ol className="mt-10 border-t" style={{ borderColor: "var(--rule)" }}>
            {HOW.steps.map((s, i) => (
              <li key={s} className="grid grid-cols-[4.5rem_1fr] items-baseline gap-4 border-b py-6 sm:grid-cols-[8rem_1fr]" style={{ borderColor: "var(--rule)" }}>
                <span className="serif text-7xl italic leading-none sm:text-8xl">{i + 1}</span>
                <p className="serif text-[1.8rem] leading-tight sm:text-[2.4rem]">{s}</p>
              </li>
            ))}
          </ol>
        ) : (
          <ol className="mt-12 flex gap-1 overflow-x-auto rounded-[4px] p-3 sm:overflow-visible" style={{ background: "var(--ink)" }}>
            {HOW.steps.map((s, i) => (
              <li key={s} className="min-w-[78%] flex-1 sm:min-w-0">
                <div className="mb-2 flex justify-between px-1" aria-hidden>
                  {Array.from({ length: 8 }).map((_, k) => (
                    <span key={k} className="h-2.5 w-3.5 rounded-[2px]" style={{ background: "var(--cream)" }} />
                  ))}
                </div>
                <Photo slot={`how-${i + 1}`} className="relative aspect-[4/3]" rounded="rounded-none" />
                <p className="mt-3 px-1 pb-1 text-[1.05rem] leading-snug" style={{ color: "var(--cream)" }}>
                  <span className="mono mr-2 text-[0.75rem]" style={{ color: "var(--stamp)" }}>
                    {String(i + 1).padStart(2, "0")}A
                  </span>
                  {s}
                </p>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-12">
          <a href={LINKS.appStore} className="btn">{HOW.button}</a>
        </div>
      </div>
    </section>
  );
}

function Grow() {
  const { picks } = useBoard();
  const mood = useMood(false);
  const v = picks.grow;
  const ideas = GROW.ideas;
  return (
    <section className={`${mood === "day" ? "day" : "night"} py-20 sm:py-28`}>
      <div className={wrap}>
        <SectionHead label={GROW.label} headline={GROW.headline} line={GROW.line} />
        {v === 0 ? (
          <ul className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            {ideas.map((it, i) => (
              <li key={it.id} className={i === 0 ? "col-span-2 row-span-2" : ""}>
                <Photo slot={it.id} className={`relative ${i === 0 ? "aspect-square" : "aspect-[4/5]"}`} />
                <p className={`mt-2 leading-snug ${i === 0 ? "serif text-2xl italic sm:text-3xl" : "text-[0.95rem]"}`}>{it.text}</p>
              </li>
            ))}
          </ul>
        ) : v === 1 ? (
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ideas.map((it, i) => (
              <li key={it.id} className="rounded-[10px] p-3" style={{ background: PASTELS[i % 4], color: "var(--ink)" }}>
                <Photo slot={it.id} className="relative aspect-[4/3]" />
                <p className="serif mt-3 px-1 pb-1 text-[1.5rem] leading-tight">{it.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-12 grid gap-8 md:grid-cols-[1fr_22rem]">
            <ol className="border-t" style={{ borderColor: "var(--rule)" }}>
              {ideas.map((it, i) => (
                <li key={it.id} className="flex items-baseline gap-4 border-b py-4" style={{ borderColor: "var(--rule)" }}>
                  <span className="stamp shrink-0">{String(i + 1).padStart(2, "0")}</span>
                  <span className="serif text-[1.6rem] leading-tight sm:text-[2rem]">{it.text}</span>
                </li>
              ))}
            </ol>
            <Photo slot={ideas[1].id} className="relative aspect-[4/5]" />
          </div>
        )}
        <div className="mt-12">
          <a href={LINKS.appStore} className="btn">{GROW.button}</a>
        </div>
      </div>
    </section>
  );
}

/** A finished-project card: always a labeled empty frame until we have real ones. */
function MadeCard({ title, who, n, className = "" }: { title: string; who: string; n: number; className?: string }) {
  return (
    <div className={className}>
      <div className="slot-empty relative aspect-[4/5] rounded-[4px]">
        <span className="stamp" style={{ color: "inherit" }}>
          Real project photo {n}
        </span>
      </div>
      <p className="serif mt-2 text-xl italic leading-tight">{title}</p>
      <p className="soft text-sm">{who}</p>
    </div>
  );
}

function Made() {
  const { picks } = useBoard();
  const mood = useMood(false);
  const v = picks.made;
  const cards = MADE.cards;
  return (
    <section id="projects" className={`${mood === "day" ? "day-cream" : "night"} scroll-mt-4 py-20 sm:py-28`}>
      <div className={wrap}>
        <SectionHead label={MADE.label} headline={MADE.headline} line={MADE.line} />
        {v === 0 ? (
          <ul className="mt-12 grid grid-cols-2 gap-5 sm:grid-cols-4">
            {cards.map((c, i) => (
              <li key={c.id} className="p-2.5 pb-4 shadow-sm" style={{ background: "var(--cream)", color: "var(--ink)", transform: `rotate(${[-2, 1.5, -1, 2][i]}deg)` }}>
                <MadeCard title={c.title} who={c.who} n={i + 1} />
              </li>
            ))}
          </ul>
        ) : v === 1 ? (
          <ul className="mt-12 grid grid-cols-2 gap-px p-px sm:grid-cols-4" style={{ background: "var(--rule)" }}>
            {cards.map((c, i) => (
              <li key={c.id} className="p-3" style={{ background: "var(--bg)" }}>
                <p className="mono mb-2 text-[0.7rem]">{String(i + 12)}A ▸</p>
                <MadeCard title={c.title} who={c.who} n={i + 1} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-12 grid gap-5 sm:grid-cols-[1.4fr_1fr]">
            <MadeCard title={cards[0].title} who={cards[0].who} n={1} />
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-1 sm:grid-rows-3">
              {cards.slice(1).map((c, i) => (
                <div key={c.id} className="grid grid-cols-1 gap-3 sm:grid-cols-[7rem_1fr] sm:items-end">
                  <div className="slot-empty relative aspect-square rounded-[4px]" />
                  <div>
                    <p className="serif text-xl italic leading-tight">{c.title}</p>
                    <p className="soft text-sm">{c.who}</p>
                    <span className="sr-only">Real project photo {i + 2}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="mt-12">
          <a href={LINKS.appStore} className="btn">{MADE.button}</a>
        </div>
      </div>
    </section>
  );
}

function Schools() {
  const { picks } = useBoard();
  const mood = useMood(true);
  const v = picks.schools;
  const mail = `mailto:${LINKS.schoolsEmail}?subject=Melange%20for%20our%20students`;
  const body = (
    <>
      <Label>{SCHOOLS.label}</Label>
      <div className="mt-3">
        <Headline text={SCHOOLS.headline} />
      </div>
      <p className="soft mt-4 max-w-xl text-lg leading-relaxed">{SCHOOLS.line}</p>
      <div className="mt-8">
        <a href={mail} className="btn">{SCHOOLS.button}</a>
      </div>
    </>
  );
  if (v === 0) {
    return (
      <section id="schools" className={`${mood} relative scroll-mt-4`}>
        <Photo slot="schools-bg" className="absolute inset-0" rounded="rounded-none" wash={mood === "night" ? "rgba(20,26,51,.62)" : "rgba(217,209,238,.65)"} />
        <div className={`${wrap} pointer-events-none relative z-[4] py-28 sm:py-40 [&>*]:pointer-events-auto`}>
          <div className="max-w-3xl">{body}</div>
        </div>
      </section>
    );
  }
  if (v === 1) {
    return (
      <section id="schools" className={`${mood} scroll-mt-4 py-20 sm:py-28`}>
        <div className={`${wrap} grid items-center gap-10 md:grid-cols-[1.2fr_1fr]`}>
          <div>{body}</div>
          <Photo slot="schools-bg" className="relative aspect-[4/5]" />
        </div>
      </section>
    );
  }
  return (
    <section id="schools" className={`${mood} relative scroll-mt-4 py-24 text-center sm:py-36`}>
      <span className="stamp absolute left-4 top-4 sm:left-8 sm:top-8" aria-hidden>REC ●</span>
      <span className="stamp absolute bottom-4 right-4 sm:bottom-8 sm:right-8" aria-hidden>CH 03</span>
      <div className={`${wrap} flex flex-col items-center`}>{body}</div>
    </section>
  );
}

function Footer() {
  const { picks } = useBoard();
  const mood = useMood(false);
  const v = picks.footer;
  const links = [
    { label: "Get the app", href: LINKS.appStore },
    { label: "Instagram", href: `https://instagram.com/${LINKS.instagram}` },
    { label: "Privacy", href: "/privacy" },
    { label: "Contact", href: "/support" },
    { label: "Sign in", href: "/app" },
    { label: "Photo credits", href: "/credits" },
  ];
  const fine = (
    <p className="soft mt-6 max-w-xl text-[0.85rem] leading-relaxed">
      {SAFETY} Made in California.
    </p>
  );
  if (v === 0) {
    return (
      <footer className={`${mood === "day" ? "day" : "night"} overflow-hidden pt-16`}>
        <div className={wrap}>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[0.95rem] font-medium">
            {links.map((l) => (
              <li key={l.label}><a href={l.href} className="underline-offset-4 hover:underline">{l.label}</a></li>
            ))}
          </ul>
          {fine}
          <p className="serif -mb-[0.18em] mt-10 text-[24vw] italic leading-[0.8] tracking-[-0.03em]" aria-hidden>
            melange
          </p>
        </div>
      </footer>
    );
  }
  if (v === 1) {
    return (
      <footer className={`${mood === "day" ? "day" : "night"} py-20 text-center`}>
        <div className={`${wrap} flex flex-col items-center`}>
          <p className="stamp">a film by friends</p>
          <p className="serif mt-3 text-6xl italic">melange</p>
          <ul className="mono mt-8 space-y-2 text-[0.85rem] uppercase tracking-[0.12em]">
            {links.map((l) => (
              <li key={l.label}><a href={l.href} className="underline-offset-4 hover:underline">{l.label}</a></li>
            ))}
          </ul>
          {fine}
        </div>
      </footer>
    );
  }
  return (
    <footer className="day py-12">
      <div className={`${wrap} flex flex-col gap-6 md:flex-row md:items-center md:justify-between`}>
        <p className="serif text-5xl italic">melange</p>
        <ul className="flex flex-wrap gap-2">
          {links.map((l, i) => (
            <li key={l.label}>
              <a href={l.href} className="inline-flex min-h-[40px] items-center rounded-full border px-4 text-sm font-medium" style={{ background: PASTELS[i % 4], borderColor: "color-mix(in srgb, var(--ink) 25%, transparent)" }}>
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div className={wrap}>{fine}</div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */

export default function OptionsBoard({ files }: { files: string[] }) {
  const [picks, setPicks] = useState<Picks>(START);
  const [photo, setPhotoState] = useState<Record<string, number>>({});
  const ctx: Ctx = {
    picks,
    files: new Set(files),
    photo,
    setPhoto: (slot, n) => setPhotoState((p) => ({ ...p, [slot]: n })),
  };
  const set = (s: Section, i: 0 | 1 | 2) => setPicks((p) => ({ ...p, [s]: i }));
  const summary = (Object.keys(CHOICES) as Section[]).map((s) => `${CHOICES[s].title}: ${CHOICES[s].options[picks[s]].name}`).join(" · ");

  return (
    <Board.Provider value={ctx}>
      <SetPick.Provider value={set}>
        <div className="site">
          <div className="day-cream border-b px-4 py-5 sm:px-8" style={{ borderColor: "var(--rule)" }}>
            <p className="stamp">Private preview · not public</p>
            <p className="serif mt-1 text-3xl italic">Pick a look</p>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed">
              Each section has a bar with 3 options. Photo slots have their own 1 / 2 / 3 buttons. When you&apos;re happy,
              copy the line below and send it to Claude.
            </p>
            <Switcher section="fonts" />
            <Switcher section="colors" />
            <p className="mono mt-3 select-all rounded-[6px] p-3 text-[0.75rem] leading-relaxed" style={{ background: "var(--lavender)" }}>
              {summary}
              {Object.keys(photo).length
                ? ` · Photos: ${Object.entries(photo).map(([k, n]) => `${k} ${n}`).join(", ")}`
                : ""}
            </p>
          </div>

          <Switcher section="hero" />
          <Hero />
          <Switcher section="roles" />
          <Roles />
          <Switcher section="how" />
          <How />
          <Switcher section="grow" />
          <Grow />
          <Switcher section="made" />
          <Made />
          <Switcher section="schools" />
          <Schools />
          <Switcher section="footer" />
          <Footer />
        </div>
      </SetPick.Provider>
    </Board.Provider>
  );
}
