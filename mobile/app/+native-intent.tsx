import { setPendingInvite, setPendingSpot, spotFromLink } from "@/lib/join";

/**
 * Links into the app (38_open_door.sql). With universal links on, a tap on
 * a melange-psi.vercel.app link opens the app instead of the website, so the
 * website's paths are mapped onto the app's screens here:
 *
 *   /i/CODE  -> sign-up with that invite code
 *   /p/ID    -> the project       /n/ID -> the event
 *   /u/NAME  -> the profile       /s/ID -> the story
 *
 * A shared link's ?i=CODE (the sharer's invite) is kept for sign-up, so
 * someone without an account who opens it can get in, and so is a spot
 * they picked on the project page (?spot=ID): the project page asks for it
 * once they're signed in. Anything else goes through untouched
 * (melange://event/ID and the like).
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const spot = spotFromLink(path);
    if (spot) setPendingSpot(spot);
    // https://host/p/ID?i=X -> /p/ID?i=X. Custom-scheme links (melange://...)
    // already name a screen.
    const rest = /^https?:\/\//i.test(path) ? path.replace(/^https?:\/\/[^/?#]*/i, "") : path;
    if (/^[a-z][a-z0-9+.-]*:/i.test(rest)) return path;
    const [pathname, query = ""] = rest.split("#")[0].split("?");
    const parts = pathname.split("/").filter(Boolean);
    const invite = new URLSearchParams(query).get("i");
    if (invite) setPendingInvite(invite);
    const [kind, id] = parts;
    if (!id || parts.length > 2) return path;
    const safe = encodeURIComponent(id);
    switch (kind) {
      case "i":
        setPendingInvite(id);
        return `/signup?invite=${safe}`;
      case "p":
        return `/post/${safe}`;
      case "n":
        return `/event/${safe}`;
      case "s":
        return `/story/${safe}`;
      case "u":
        return `/u/${safe}`;
      default:
        return path;
    }
  } catch {
    return path;
  }
}
