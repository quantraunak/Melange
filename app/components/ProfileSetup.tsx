"use client";

import { useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { uploadFile, type Profile } from "../lib/db";
import { CATEGORIES, roleFromMakes, suggestSeeks } from "../lib/categories";
import { CODE_OF_CONDUCT } from "../lib/conduct";
import { SCENES } from "../lib/scenes";

/**
 * Finish your profile (website). The same things the app asks for, on one
 * page; nothing else opens until complete_profile() says it's done
 * (32_who_can_join.sql).
 */
export default function ProfileSetup({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const userId = profile.user_id;
  const hasSchool = profile.badge === "student" || profile.badge === "alum";
  const needsRules = !profile.adult_at || !profile.conduct_at;

  const [adult, setAdult] = useState(!!profile.adult_at);
  const [conduct, setConduct] = useState(!!profile.conduct_at);
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url);
  const [photos, setPhotos] = useState<string[]>(profile.portfolio_urls ?? []);
  const [name, setName] = useState(profile.name ?? "");
  const [handle, setHandle] = useState(profile.handle && /^[a-z0-9._]{3,20}$/.test(profile.handle) ? profile.handle : "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [scene, setScene] = useState<string>(profile.scene ?? "");
  const [graduated, setGraduated] = useState<boolean>(profile.badge === "alum");
  const [school, setSchool] = useState(profile.school ?? "");
  const [gradYear, setGradYear] = useState(profile.grad_year ? String(profile.grad_year) : "");
  const [makes, setMakes] = useState<string[]>(profile.makes ?? []);
  const [makesOther, setMakesOther] = useState(profile.makes_other ?? "");
  const [seeks, setSeeks] = useState<string[]>(profile.seeks ?? []);
  const [seeksOther, setSeeksOther] = useState(profile.seeks_other ?? "");
  const [seeksTouched, setSeeksTouched] = useState((profile.seeks ?? []).length > 0);
  const [grows, setGrows] = useState<string[]>(profile.grows ?? []);
  const [growsOther, setGrowsOther] = useState(profile.grows_other ?? "");
  const [instagram, setInstagram] = useState(profile.instagram_url ?? "");
  const [reel, setReel] = useState(profile.reel_url ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File, kind: "avatar" | "photo") => {
    setBusy(true);
    setError(null);
    const { url, error: err } = await uploadFile(userId, kind === "avatar" ? "avatars" : "posts", file);
    if (!url) {
      setBusy(false);
      setError(err || "That photo didn't upload.");
      return;
    }
    const patch = kind === "avatar" ? { avatar_url: url } : { portfolio_urls: [...photos, url] };
    const { error: saveErr } = await supabase.from("profiles").update(patch).eq("user_id", userId);
    setBusy(false);
    if (saveErr) return setError(saveErr.message);
    if (kind === "avatar") setAvatar(url);
    else setPhotos((p) => [...p, url]);
  };

  const onMakes = (next: string[]) => {
    setMakes(next);
    if (!seeksTouched) setSeeks(suggestSeeks(next));
  };

  const submit = async () => {
    const h = handle.toLowerCase().replace(/^@+/, "");
    const problem =
      needsRules && !adult ? "Check the box to confirm you're 18 or older." :
      needsRules && !conduct ? "Check the box to agree to the code of conduct." :
      !avatar ? "Add a profile photo." :
      photos.length < 1 ? "Add one more photo." :
      !name.trim() ? "Add your name." :
      !/^[a-z0-9._]{3,20}$/.test(h) ? "Usernames are 3 to 20 letters, numbers, periods or underscores." :
      !bio.trim() ? "Add a short bio." :
      !scene ? "Pick where you are." :
      scene === "outside" ? "Melange is in California for now. If you live here or work remotely, pick that instead." :
      hasSchool && !school.trim() ? "Add your school." :
      hasSchool && graduated && !/^\d{4}$/.test(gradYear) ? "Add the year you graduated." :
      !makes.length ? "Pick at least one thing you make." :
      !seeks.length ? "Pick who you're looking for." :
      grows.length < 1 || grows.length > 2 ? "Pick 1 or 2 skills you want to build." :
      (makes.includes("other") && !makesOther.trim()) ||
      (seeks.includes("other") && !seeksOther.trim()) ||
      (grows.includes("other") && !growsOther.trim()) ? "Type a few words for Other." :
      null;
    if (problem) return setError(problem);

    setBusy(true);
    setError(null);
    try {
      if (needsRules) {
        const { error: e } = await supabase.rpc("agree_to_rules");
        if (e) return setError(e.message);
      }
      if (h !== profile.handle) {
        const { error: e } = await supabase.rpc("set_handle", { p_handle: h });
        if (e) return setError(e.message);
      }
      const { error: e1 } = await supabase.rpc("set_scene", { p_scene: scene });
      if (e1) return setError(e1.message);
      if (hasSchool) {
        const { error: e2 } = await supabase.rpc("set_school", {
          p_school: school.trim(),
          p_graduated: graduated,
          p_grad_year: gradYear ? Number(gradYear) : null,
        });
        if (e2) return setError(e2.message);
      }
      const { error: e3 } = await supabase
        .from("profiles")
        .update({
          name: name.trim(),
          bio: bio.trim(),
          role: roleFromMakes(makes, makesOther),
          makes,
          makes_other: makes.includes("other") ? makesOther.trim() : null,
          seeks,
          seeks_other: seeks.includes("other") ? seeksOther.trim() : null,
          grows,
          grows_other: grows.includes("other") ? growsOther.trim() : null,
          instagram_url: instagram.trim() || null,
          reel_url: reel.trim() || null,
        })
        .eq("user_id", userId);
      if (e3) return setError(e3.message);
      const { data: missing, error: e4 } = await supabase.rpc("complete_profile");
      if (e4) return setError(e4.message);
      if ((missing as string[] | null)?.length) return setError(`Still missing: ${(missing as string[]).join(", ")}.`);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const picker = (
    value: string[],
    set: (v: string[]) => void,
    other: string,
    setOther: (t: string) => void,
    max?: number
  ) => (
    <div className="grid gap-2">
      {CATEGORIES.map((c) => {
        const on = value.includes(c.id);
        return (
          <div key={c.id}>
            <button
              type="button"
              onClick={() => {
                if (on) return set(value.filter((v) => v !== c.id));
                const next = [...value, c.id];
                set(max && next.length > max ? next.slice(next.length - max) : next);
              }}
              className={`w-full rounded-lg border px-3 py-2 text-left ${on ? "border-gray-900 bg-gray-50" : "border-gray-300 bg-white"}`}
              aria-pressed={on}
            >
              <span className="font-semibold">{on ? "✓ " : ""}{c.label}</span>
              {c.hint ? <span className="block text-xs text-gray-500">{c.hint}</span> : null}
            </button>
            {c.id === "other" && on ? (
              <input
                className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2"
                placeholder="A few words, like Tattoo art"
                maxLength={40}
                value={other}
                onChange={(e) => setOther(e.target.value)}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );

  const input = "w-full rounded-lg border border-gray-300 px-3 py-2";
  const label = "block text-sm font-semibold text-gray-700 mb-1";

  return (
    <div className="min-h-screen bg-paper px-4 py-10 text-ink">
      <div className="mx-auto max-w-xl space-y-8">
        <h1 className="font-display text-4xl font-semibold">Finish your Melange profile ✨</h1>

        {needsRules ? (
          <section className="space-y-3">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {CODE_OF_CONDUCT.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <label className="flex gap-2"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> I&apos;m 18 or older</label>
            <label className="flex gap-2"><input type="checkbox" checked={conduct} onChange={(e) => setConduct(e.target.checked)} /> I agree to the code of conduct</label>
          </section>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Your photos</h2>
          <div className="flex items-center gap-4">
            {avatar ? <img src={avatar} alt="" className="h-20 w-20 rounded-full object-cover" /> : <div className="h-20 w-20 rounded-full bg-gray-200" />}
            <label className="cursor-pointer font-semibold text-blue-700">
              {avatar ? "Change profile photo" : "Add a profile photo"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], "avatar")} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <img key={p} src={p} alt="" className="h-20 w-20 rounded object-cover" />
            ))}
            <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded border-2 border-dashed border-gray-300 text-sm text-gray-500">
              + Photo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], "photo")} />
            </label>
          </div>
          <p className="text-sm text-gray-500">A photo of you, and one more: you again, or something you made.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">About you</h2>
          <div><span className={label}>Your name</span><input className={input} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div>
            <span className={label}>Username</span>
            <input
              className={input}
              placeholder="@jolea.h"
              value={handle ? `@${handle}` : ""}
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9._]/g, "").slice(0, 20))}
            />
          </div>
          <div><span className={label}>Short bio</span><textarea className={input} rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} /></div>
          <div>
            <span className={label}>Where are you?</span>
            <select className={input} value={scene} onChange={(e) => setScene(e.target.value)}>
              <option value="">Pick one</option>
              {SCENES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
              <option value="outside">Outside California</option>
            </select>
            {scene === "outside" ? (
              <p className="mt-1 text-sm text-red-700">Melange is in California for now. If you live here or work remotely, pick that instead.</p>
            ) : null}
          </div>
        </section>

        {hasSchool ? (
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">Your school</h2>
            <div className="flex gap-4">
              <label className="flex gap-2"><input type="radio" checked={!graduated} onChange={() => setGraduated(false)} /> Current student</label>
              <label className="flex gap-2"><input type="radio" checked={graduated} onChange={() => setGraduated(true)} /> Graduate</label>
            </div>
            <input className={input} placeholder="Your school" value={school} onChange={(e) => setSchool(e.target.value)} />
            <input
              className={input}
              inputMode="numeric"
              placeholder={graduated ? "Year you graduated" : "Graduation year (optional)"}
              value={gradYear}
              onChange={(e) => setGradYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
            />
          </section>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">I make</h2>
          {picker(makes, onMakes, makesOther, setMakesOther)}
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">I&apos;m looking for</h2>
          {picker(seeks, (v) => { setSeeksTouched(true); setSeeks(v); }, seeksOther, setSeeksOther)}
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Skills I want to build</h2>
          <p className="text-sm text-gray-500">What skills do you want to build for your portfolio? Pick 1 or 2.</p>
          {picker(grows, setGrows, growsOther, setGrowsOther, 2)}
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Links to your work (optional)</h2>
          <input className={input} placeholder="Instagram, like @yourname" value={instagram} onChange={(e) => setInstagram(e.target.value)} />
          <input className={input} placeholder="Portfolio, reel or website" value={reel} onChange={(e) => setReel(e.target.value)} />
        </section>

        {error ? <p className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-700">{error}</p> : null}
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="melange-btn-primary w-full rounded-lg px-6 py-3 font-semibold text-white"
        >
          {busy ? "Saving…" : "Finish"}
        </button>
      </div>
    </div>
  );
}
