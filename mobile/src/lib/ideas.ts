import type { CategoryId } from "./categories";

/** Project ideas by category, shown on the Ideas page. */
export const IDEAS: Record<CategoryId, string[]> = {
  film: ["Shoot a music video with a musician.", "Make a short film with an actor and a writer."],
  photo: ["Do a shoot with a model and a stylist.", "Shoot cover art for a musician."],
  writing: ["Write a song with a musician and get a videographer to film it.", "Make a poetry book with an illustrator."],
  art: ["Illustrate a writer's book or poem.", "Make cover art for a musician."],
  design: ["Make a logo for a startup.", "Design a zine with a writer."],
  music: ["Write a song with a writer and get a videographer to film it.", "Score a short film."],
  acting: ["Act in a short film.", "Film a scene for your reel with a videographer."],
  dance: ["Dance in a music video.", "Film a dance piece with a videographer."],
  modeling: ["Model for a photographer.", "Model a designer's or stylist's looks."],
  styling: ["Style a photoshoot with a photographer and model.", "Style a music video."],
  marketing: ["Run a launch for a startup.", "Make content for a musician's release."],
  entrepreneurship: [
    "Get a logo from a designer and product photos from a photographer.",
    "Launch with a marketer.",
  ],
  other: ["Post your idea and list who you need."],
};
