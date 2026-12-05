"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMinorMoney } from "@/lib/money";

type Props = { roomTypeId: string; ratePlanId: string; checkIn: string; checkOut: string; guests: number };
type ApiResponse = { data?: Record<string, unknown>; error?: { code?: string; message?: string } };

export default function CheckoutForm(props: Props) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [outcome, setOutcome] = useState<"succeeded" | "failed">("succeeded");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [total, setTotal] = useState("");

  async function post(path: string, body: object, idempotencyKey?: string): Promise<ApiResponse> {
    const response = await fetch(`/api/tripsphere/${path}`, {
      method: "POST", headers: { "content-type": "application/json", ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}) },
      body: JSON.stringify(body),
    });
    const payload = await response.json() as ApiResponse;
    if (!response.ok) throw new Error(payload.error?.message ?? "The request could not be completed.");
    return payload;
  }

  async function submit(form: FormData) {
    setBusy(true); setMessage(""); setConfirmation("");
    try {
      const email = String(form.get("email") ?? "");
      const password = String(form.get("password") ?? "");
      if (mode === "register") await post("auth/register", { email, password, fullName: String(form.get("fullName") ?? "") });
      else await post("auth/login", { email, password });
      const hold = await post("holds", {
        roomTypeId: props.roomTypeId, ratePlanId: props.ratePlanId,
        checkIn: props.checkIn, checkOut: props.checkOut, quantity: 1,
      }, crypto.randomUUID());
      const holdId = String(hold.data?.id ?? "");
      if (!holdId) throw new Error("The room hold was not created. Please retry the search.");
      const reservation = await post("reservations", { holdId });
      const reservationId = String(reservation.data?.id ?? "");
      if (!reservationId) throw new Error("The reservation could not be created.");
      const minorUnits = Number(reservation.data?.total_minor_units);
      const currency = String(reservation.data?.currency ?? "USD");
      if (Number.isFinite(minorUnits)) setTotal(formatMinorMoney(minorUnits, currency));
      const payment = await post(`reservations/${reservationId}/pay`, { outcome }, crypto.randomUUID());
      const status = String(payment.data?.status ?? "");
      if (status === "confirmed") setConfirmation(String(reservation.data?.confirmation_code ?? "Reservation confirmed"));
      else setMessage("Sandbox payment failed. The reservation was not confirmed and the room was released.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally { setBusy(false); }
  }

  return <main className="checkout-page"><header className="topbar"><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link><Link className="host-link" href="/">Back to exploring</Link></header><section className="checkout-card"><p className="eyebrow">JUST A FEW DETAILS</p><h1>Make it a stay.</h1><p className="checkout-dates">{props.checkIn} to {props.checkOut} · {props.guests} guest{props.guests === 1 ? "" : "s"}</p>
    {confirmation ? <div className="notice success"><strong>Your stay is confirmed.</strong><p>Confirmation code</p><code>{confirmation}</code>{total && <p>Total: <strong>{total}</strong></p>}<p>Payment was simulated in the TripSphere sandbox. No money was charged.</p><Link href="/trips">View your trips ↗</Link></div> : <><div className="auth-tabs"><button type="button" aria-pressed={mode === "register"} onClick={() => setMode("register")}>Create account</button><button type="button" aria-pressed={mode === "login"} onClick={() => setMode("login")}>Sign in</button></div><form action={(form) => void submit(form)} className="checkout-fields">
      {mode === "register" && <label>Your name<input name="fullName" autoComplete="name" required maxLength={120}/></label>}
      <label>Email address<input type="email" name="email" autoComplete="email" required maxLength={254}/></label>
      <label>Password<input type="password" name="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={mode === "register" ? 12 : 1} maxLength={72} required/>{mode === "register" && <small>Use at least 12 characters.</small>}</label>
      <label>Sandbox payment result<select value={outcome} onChange={(event) => setOutcome(event.target.value as "succeeded" | "failed")}><option value="succeeded">Simulate successful payment</option><option value="failed">Simulate failed payment</option></select></label>
      {message && <div className="notice" role="alert">{message}</div>}
      {total && <p>Total for this stay: <strong>{total}</strong></p>}<button className="checkout-submit" type="submit" disabled={busy}>{busy ? "Securing your room…" : "Reserve and pay in sandbox"}</button>
    </form><p className="sandbox-note">A real room hold lasts 10 minutes. Payment is simulated; no card details or real charges are involved.</p></>}
  </section><footer><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link><span>Thoughtful stays, safely booked</span></footer></main>;
}
