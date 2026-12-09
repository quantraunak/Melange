import { DM_Sans, IBM_Plex_Mono, Instrument_Serif } from "next/font/google";

// The public site's three faces. Headlines: Instrument Serif (our campus
// flyers). Body: DM Sans. Labels: IBM Plex Mono in caps, like a digicam
// date stamp. Loaded here, not in the root layout, so the signed-in /app
// keeps its own fonts until it's restyled.
export const serif = Instrument_Serif({
  variable: "--font-site-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const sans = DM_Sans({
  variable: "--font-site-sans",
  subsets: ["latin"],
});

export const mono = IBM_Plex_Mono({
  variable: "--font-site-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const siteFonts = `${serif.variable} ${sans.variable} ${mono.variable}`;
