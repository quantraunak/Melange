/**
 * Universal links: tells iOS that the Melange app (team SDKRPU3SS6, bundle
 * com.melange.app) opens invite, project, profile, event and story links.
 * The app maps them onto its screens in mobile/app/+native-intent.tsx.
 * iOS fetches this once per install, through Apple's CDN, as JSON with no
 * redirect.
 */
const APP_ID = "SDKRPU3SS6.com.melange.app";
const PATHS = ["/i/*", "/p/*", "/u/*", "/n/*", "/s/*"];

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    applinks: {
      apps: [],
      details: [
        {
          appIDs: [APP_ID],
          components: PATHS.map((p) => ({ "/": p })),
          // iOS 12 and older read these instead.
          appID: APP_ID,
          paths: PATHS,
        },
      ],
    },
  });
}
