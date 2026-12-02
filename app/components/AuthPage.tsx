"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabaseClient";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";

import MelangeApp from "./MelangeApp";
import Logo from "./Logo";
import { trackEvent } from "../lib/analytics";

export default function AuthPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState("login");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [signupNotice, setSignupNotice] = useState<string | null>(null);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });

  // Password reset ("forgot password") — inline on the login tab rather than a
  // separate route, so the person never loses the email they already typed.
  const [resetOpen, setResetOpen] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const [signupForm, setSignupForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    handle: "",
    gradYear: "",
    invite: "",
  });

  const [adult, setAdult] = useState(false);
  const [conduct, setConduct] = useState(false);
  const [signupBusy, setSignupBusy] = useState(false);

  // An invite link (/i/CODE) sends people here with ?invite=CODE.
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("invite");
    if (code) {
      setSignupForm((f) => ({ ...f, invite: code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16) }));
      setActiveTab("signup");
    }
  }, []);

  const suggestHandle = async () => {
    if (signupForm.handle || !signupForm.name.trim()) return;
    const { data } = await supabase.rpc("suggest_handle", { p_name: signupForm.name.trim() });
    if (typeof data === "string") setSignupForm((f) => (f.handle ? f : { ...f, handle: data }));
  };

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setSession(data.session ?? null);
        setLoading(false);
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : "Unknown error";
        setSessionError(message);
        setLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: loginForm.email,
      password: loginForm.password,
    });
    if (error) setLoginError(error.message);
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = loginForm.email.trim();
    if (!email) {
      setResetError("Enter the email you signed up with.");
      return;
    }
    setResetBusy(true);
    setResetError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setResetBusy(false);
    // Supabase returns success for unknown addresses on purpose — surfacing
    // "no such user" would let anyone probe for who has a Melange account.
    if (error) setResetError(error.message);
    else setResetSent(true);
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError(null);
    const email = signupForm.email.trim().toLowerCase();
    const handle = signupForm.handle.toLowerCase().replace(/^@+/, "");

    if (!signupForm.name.trim()) return setSignupError("Add your name.");
    if (signupForm.password.length < 6) return setSignupError("Your password needs at least 6 characters.");
    if (signupForm.password !== signupForm.confirmPassword) return setSignupError("The passwords don't match.");
    if (!/^[a-z0-9._]{3,20}$/.test(handle)) {
      return setSignupError("Pick a username: 3 to 20 letters, numbers, periods or underscores.");
    }
    if (signupForm.gradYear && !/^\d{4}$/.test(signupForm.gradYear)) return setSignupError("Graduation year looks like 2027.");
    if (!adult) return setSignupError("Check the box to confirm you're 18 or older.");
    if (!conduct) return setSignupError("Check the box to agree to the code of conduct.");

    setSignupBusy(true);
    try {
      // Who can join (32_who_can_join.sql): a college email, or an invite.
      const { data: check, error: checkErr } = await supabase.rpc("join_check", {
        p_email: email,
        p_token: signupForm.invite || null,
      });
      // Before 32_who_can_join.sql runs there is no join_check, and no rule
      // to check: sign up the old way rather than turn everyone away.
      const noRules = !!checkErr && /join_check|could not find|does not exist/i.test(checkErr.message);
      if (checkErr && !noRules) return setSignupError(checkErr.message);
      if (!noRules && !check?.ok) return setSignupError(check?.message ?? "You can't sign up with that email.");
      const { data: free } = await supabase.rpc("handle_available", { p_handle: handle });
      if (free === false) return setSignupError(`@${handle} is taken. Try another username.`);

      const { data, error } = await supabase.auth.signUp({
        email,
        password: signupForm.password,
        // The database makes the profile from these.
        options: {
          data: {
            name: signupForm.name.trim(),
            handle,
            invite: signupForm.invite || null,
            grad_year: signupForm.gradYear || null,
            adult: "true",
            conduct: "true",
          },
        },
      });
      // Already have an account with this email: say so and point to sign in.
      const alreadyThere =
        (error && /already (registered|been registered|exists)/i.test(error.message)) ||
        (!error && data.user && (data.user.identities?.length ?? 1) === 0);
      if (alreadyThere) {
        setSignupError(null);
        setLoginForm((f) => ({ ...f, email }));
        setActiveTab("login");
        setLoginError("You already have an account with that email. Sign in, or tap Forgot password to reset it.");
        return;
      }
      if (error) {
        setSignupError(/database error/i.test(error.message) ? check?.message ?? error.message : error.message);
        return;
      }
      trackEvent("signup_completed", { how: check?.how ?? "" });
      // Email confirmation: no session until they click the link.
      if (!data.session) {
        setSignupNotice(`We sent a link to ${email}. Click it to confirm your email, then sign in to set up your profile.`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      setSignupError(`Something went wrong: ${message}`);
    } finally {
      setSignupBusy(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
  };

  if (loading) return null;

  if (sessionError) {
    return (
      <div className="melange-bg min-h-screen flex flex-col items-center justify-center p-4">
        <Card className="melange-frame w-full max-w-[420px] rounded-[24px] overflow-hidden border-0">
          <CardContent className="p-6 text-center space-y-4">
            <p className="text-sm text-gray-700">
              Something went wrong loading your session.
            </p>
            <p className="text-xs text-gray-400">{sessionError}</p>
            <Button
              className="melange-btn-primary w-full border-0 font-semibold"
              onClick={() => window.location.reload()}
            >
              Reload
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (session) {
    return <MelangeApp onSignOut={handleSignOut} />;
  }

  return (
    <div className="melange-bg min-h-screen flex flex-col items-center justify-center p-4">
      <Card className="melange-frame w-full max-w-[500px] rounded-[28px] overflow-hidden border-0 py-0 gap-0">
        <CardHeader className="px-6 py-7 flex items-center gap-4 border-b border-rule [&]:space-y-0">
          <Logo size="lg" />
          <div>
            <CardTitle className="melange-wordmark text-4xl leading-none">Melange</CardTitle>
            <p className="text-sm text-muted-ink mt-2">Sign in to see your people and what they&apos;re making.</p>
          </div>
        </CardHeader>

        <CardContent className="p-6">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="grid w-full grid-cols-2 mb-4">
              <TabsTrigger value="login">Login</TabsTrigger>
              <TabsTrigger value="signup">Sign Up</TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <Label htmlFor="login-email">Email</Label>
                  <Input
                    id="login-email"
                    type="email"
                    value={loginForm.email}
                    onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="login-password">Password</Label>
                  <Input
                    id="login-password"
                    type="password"
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    required
                  />
                </div>
                {loginError && (
                  <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-2">
                    {loginError}
                  </p>
                )}

                <Button type="submit" className="melange-btn-primary w-full border-0 font-semibold">
                  Login
                </Button>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setResetOpen((v) => !v);
                      setResetSent(false);
                      setResetError(null);
                    }}
                    className="text-sm text-blue-700 hover:text-blue-900 font-medium"
                  >
                    Forgot password?
                  </button>
                </div>
              </form>

              {resetOpen && (
                <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
                  {resetSent ? (
                    <div className="space-y-1.5">
                      <p className="text-sm font-semibold text-gray-900">Check your email</p>
                      <p className="text-sm text-gray-600">
                        If an account exists for{" "}
                        <span className="font-medium text-gray-900">{loginForm.email.trim()}</span>,
                        an email with a code is on its way.{" "}
                        <Link href="/reset-password" className="font-semibold text-blue-700 hover:underline">
                          Enter the code
                        </Link>{" "}
                        or open the link in the email. Asked more than once? Use the newest email.
                      </p>
                      <p className="text-xs text-gray-400 pt-1">
                        Nothing after a minute? Check spam, and confirm it&apos;s the address you
                        signed up with.
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={handleResetRequest} className="space-y-2.5">
                      <div>
                        <Label htmlFor="reset-email">Email</Label>
                        <Input
                          id="reset-email"
                          type="email"
                          value={loginForm.email}
                          onChange={(e) =>
                            setLoginForm({ ...loginForm, email: e.target.value })
                          }
                          placeholder="you@example.com"
                          required
                        />
                      </div>
                      {resetError && (
                        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-2">
                          {resetError}
                        </p>
                      )}
                      <Button
                        type="submit"
                        disabled={resetBusy}
                        className="melange-btn-primary w-full border-0 font-semibold"
                      >
                        {resetBusy ? "Sending…" : "Send reset link"}
                      </Button>
                    </form>
                  )}
                </div>
              )}
            </TabsContent>

            <TabsContent value="signup">
              <form onSubmit={handleSignup} className="space-y-4">
                <p className="text-sm text-gray-600">
                  For California artists. Students, use your school email. Invited by a
                  friend? Use the email they invited, or their invite code.
                </p>
                <div>
                  <Label htmlFor="signup-name">Your name</Label>
                  <Input
                    id="signup-name"
                    value={signupForm.name}
                    onChange={(e) => setSignupForm({ ...signupForm, name: e.target.value })}
                    onBlur={suggestHandle}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="signup-email">Email</Label>
                  <Input
                    id="signup-email"
                    type="email"
                    placeholder="you@school.edu"
                    value={signupForm.email}
                    onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="signup-password">Password</Label>
                  <Input
                    id="signup-password"
                    type="password"
                    value={signupForm.password}
                    onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="signup-confirm-password">Confirm password</Label>
                  <Input
                    id="signup-confirm-password"
                    type="password"
                    value={signupForm.confirmPassword}
                    onChange={(e) => setSignupForm({ ...signupForm, confirmPassword: e.target.value })}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="signup-handle">Username</Label>
                  <Input
                    id="signup-handle"
                    placeholder="@jolea.h"
                    value={signupForm.handle ? `@${signupForm.handle}` : ""}
                    onChange={(e) =>
                      setSignupForm({
                        ...signupForm,
                        handle: e.target.value.toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9._]/g, "").slice(0, 20),
                      })
                    }
                    autoCapitalize="none"
                  />
                </div>

                <div>
                  <Label htmlFor="signup-year">Graduation year (optional)</Label>
                  <Input
                    id="signup-year"
                    inputMode="numeric"
                    placeholder="2027"
                    value={signupForm.gradYear}
                    onChange={(e) => setSignupForm({ ...signupForm, gradYear: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                  />
                </div>

                <div>
                  <Label htmlFor="signup-invite">Invite code (optional)</Label>
                  <Input
                    id="signup-invite"
                    value={signupForm.invite}
                    onChange={(e) =>
                      setSignupForm({ ...signupForm, invite: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16) })
                    }
                  />
                </div>

                {[
                  { on: adult, set: setAdult, label: <>I&apos;m 18 or older</> },
                  {
                    on: conduct,
                    set: setConduct,
                    label: (
                      <>
                        I agree to the{" "}
                        <Link href="/conduct" target="_blank" className="text-blue-700 font-semibold hover:underline">
                          code of conduct
                        </Link>
                        , the{" "}
                        <Link href="/terms" target="_blank" className="text-blue-700 font-semibold hover:underline">
                          Terms
                        </Link>{" "}
                        and the{" "}
                        <Link href="/privacy" target="_blank" className="text-blue-700 font-semibold hover:underline">
                          Privacy Policy
                        </Link>
                        .
                      </>
                    ),
                  },
                ].map((c, i) => (
                  <label key={i} className="flex items-start gap-2.5 cursor-pointer select-none">
                    <button
                      type="button"
                      onClick={() => c.set((v: boolean) => !v)}
                      className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                        c.on ? "bg-blue-600 border-blue-600" : "border-gray-300 bg-white"
                      }`}
                      aria-checked={c.on}
                      role="checkbox"
                    >
                      {c.on ? <Check className="h-2.5 w-2.5 text-white" /> : null}
                    </button>
                    <span className="text-sm text-gray-700 leading-snug">{c.label}</span>
                  </label>
                ))}

                {signupNotice && (
                  <p className="text-sm text-gray-800 bg-gray-50 border border-gray-200 rounded-md p-2">
                    {signupNotice}
                  </p>
                )}

                {signupError && (
                  <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-2">
                    {signupError}
                  </p>
                )}

                <Button type="submit" disabled={signupBusy} className="melange-btn-primary w-full border-0 font-semibold">
                  {signupBusy ? "Creating your account…" : "Create account"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
