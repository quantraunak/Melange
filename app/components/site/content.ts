// Everything the public homepage says, in one place. Short on purpose.

/** Placeholders to fill in. Search the codebase for these names. */
export const LINKS = {
  appStore: "https://apps.apple.com/us/app/melange-creative-collabs/id6774481477",
  /** "Get matched": the matching form. Paste its link here. */
  getMatched: "#get-matched-link-goes-here",
  /** "Talk to us" in For schools. Put the real address here. */
  schoolsEmail: "hello@your-email-here.com",
  /** Instagram handle, without the @. */
  instagram: "your-handle",
};

export const HERO = {
  label: "For California students and recent grads",
  headline: "Make something together.",
  line: "Find people to make films, zines, music videos, and shoots with. Post a project, pick your team, and grow your portfolio.",
};

export const ROLES = [
  "Film and video",
  "Photo",
  "Writing and poetry",
  "Illustration and art",
  "Design",
  "Music",
  "Acting and performance",
  "Dance",
  "Modeling",
  "Fashion and styling",
  "Marketing and social media",
  "Entrepreneurship and startups",
];

export const HOW = {
  label: "How it works",
  headline: "Three steps. Zero invoices.",
  steps: [
    "Tell us what you make and who you're looking for.",
    "Post a project, or swipe through everyone else's.",
    "Make it together and add it to your portfolio.",
  ],
  button: "Get the app",
};

export const GROW = {
  label: "Grow your portfolio",
  headline: "Trade skills, not money.",
  line: "Nobody pays anybody. Everybody leaves with something for the portfolio.",
  button: "Find your people",
  ideas: [
    { id: "idea-song", text: "Write a song with a writer. Get a videographer to film it." },
    { id: "idea-shoot", text: "Do a shoot with a model and a stylist." },
    { id: "idea-poetry", text: "Illustrate a writer's poetry book." },
    { id: "idea-cover", text: "Make cover art for a musician." },
    { id: "idea-zine", text: "Make a zine with a poet and a photographer." },
    { id: "idea-lookbook", text: "Shoot a lookbook for a friend's tiny brand." },
  ],
};

export const MADE = {
  label: "Made on Melange",
  headline: "Fresh off the camera roll.",
  line: "Real projects by real people. Coming soon.",
  button: "See more in the app",
  /** Placeholders only: never fill these with stock photos or made-up people. */
  cards: [1, 2, 3, 4].map((n) => ({ id: `made-${n}`, title: "[Project name]", who: "[Who made it]" })),
};

export const SCHOOLS = {
  label: "For schools",
  headline: "A creative program for your students.",
  line: "Verified students only. Projects get finished, and you get a showcase at the end.",
  button: "Talk to us",
};

export const SAFETY = "18+ only. Block or report anyone, anytime. We read every report.";

/**
 * Every photo slot on the page, with what goes in it and where to look.
 * Files live in public/brand/ as `${id}-${1|2|3}.jpg`; drop a file in with
 * that name and the slot shows it. Mood images only: never suggest the
 * person in a stock photo uses Melange.
 */
export type PhotoSlot = { id: string; what: string; search: string; size: string };

export const PHOTO_SLOTS: Record<string, PhotoSlot> = {
  "hero-poster": {
    id: "hero-poster",
    what: "Still for the hero video: friends on a lavender backdrop with a film camera",
    search: "lavender backdrop, film camera hands",
    size: "1920×1080",
  },
  "how-1": { id: "how-1", what: "Hands holding a sketchbook or a camera", search: "film camera hands", size: "1200×1500" },
  "how-2": { id: "how-2", what: "Polaroids spread on a table", search: "polaroid photos", size: "1200×1500" },
  "how-3": { id: "how-3", what: "Friends taking photos, from behind or far away", search: "friends taking photos", size: "1200×1500" },
  "idea-song": { id: "idea-song", what: "A mic or a guitar in soft light", search: "pastel studio, microphone", size: "1200×1500" },
  "idea-shoot": { id: "idea-shoot", what: "Legs in colored tights on a pastel backdrop", search: "colored tights", size: "1200×1500" },
  "idea-poetry": { id: "idea-poetry", what: "An open notebook, pencils, sheer curtain light", search: "sheer curtains, notebook", size: "1200×1500" },
  "idea-cover": { id: "idea-cover", what: "Vinyl records or a paint palette", search: "vintage records pastel", size: "1200×1500" },
  "idea-zine": { id: "idea-zine", what: "Ribbon bows, cut paper, a photocopied page", search: "ribbon bows", size: "1200×1500" },
  "idea-lookbook": { id: "idea-lookbook", what: "A velvet couch with clothes on it", search: "vintage velvet couch", size: "1200×1500" },
  "schools-bg": { id: "schools-bg", what: "A room at night lit blue, curtains, a window", search: "night bedroom blue light", size: "2000×1200" },
};

export const HERO_VIDEO = {
  label: "VIDEO: friends on a lavender backdrop passing a film camera, 6 sec loop",
  /** public/brand/hero-loop-1.mp4 … -3.mp4, plus hero-loop.mp4 for our own. */
  files: ["hero-loop-1.mp4", "hero-loop-2.mp4", "hero-loop-3.mp4"],
  searches: ["film camera friends", "pastel studio", "night window blue"],
};
