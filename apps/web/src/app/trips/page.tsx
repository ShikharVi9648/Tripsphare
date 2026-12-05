"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatMinorMoney } from "@/lib/money";

type Trip = {
  id: string; status: string; confirmation_code: string; check_in: string; check_out: string;
  property_name: string; city: string; country_code: string; room_type: string;
  currency: string; total_minor_units: string;
};
type ApiResult = { data?: Trip[]; error?: { message?: string } };

export default function TripsPage() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [message, setMessage] = useState("Loading your trips…");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const response = await fetch("/api/tripsphere/reservations", { cache: "no-store" });
    const payload = await response.json() as ApiResult;
    if (!response.ok) { setMessage(response.status === 401 ? "Sign in at checkout to view your trips." : payload.error?.message ?? "Trips could not be loaded."); return; }
    setTrips(payload.data ?? []);
    setMessage(payload.data?.length ? "" : "You don't have any trips yet. Search for a stay to get started.");
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  async function cancel(trip: Trip) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/tripsphere/reservations/${trip.id}/cancel`, {
        method: "POST", headers: { "idempotency-key": crypto.randomUUID() },
      });
      const payload = await response.json() as { data?: { id?: string }; error?: { message?: string } };
      if (!response.ok) throw new Error(payload.error?.message ?? "Cancellation was not completed.");
      if (payload.data?.id) {
        const refund = await fetch(`/api/tripsphere/refunds/${payload.data.id}/process`, {
          method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
          body: JSON.stringify({ outcome: "succeeded" }),
        });
        if (!refund.ok) throw new Error("Cancellation was recorded, but the sandbox refund needs attention.");
      }
      setMessage("Reservation cancelled. The sandbox refund was processed.");
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Cancellation failed."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await fetch("/api/tripsphere/auth/logout", { method: "POST" });
    setTrips([]); setMessage("You are signed out.");
  }

  return <main className="search-results trips-page"><header className="topbar"><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link><nav><button className="host-link" type="button" onClick={() => void signOut()}>Sign out</button></nav></header><p className="eyebrow">YOUR JOURNEYS</p><h1>Your trips</h1><p>Reservations, dates, and sandbox payment status in one place.</p>{message && <div className="notice" role="status">{message}</div>}<div className="result-list">{trips.map((trip) => <article key={trip.id} className="trip-card"><div><p className="eyebrow">{trip.city}, {trip.country_code}</p><h2>{trip.property_name}</h2><p>{trip.room_type} · {trip.check_in} to {trip.check_out}</p><p>Confirmation <code>{trip.confirmation_code}</code> · <span className={`trip-status ${trip.status}`}>{trip.status.replaceAll("_", " ")}</span></p><p className="price"><strong>{formatMinorMoney(Number(trip.total_minor_units), trip.currency)}</strong> total</p></div>{trip.status === "confirmed" && <button type="button" disabled={busy} onClick={() => void cancel(trip)}>Cancel and refund in sandbox</button>}</article>)}</div><Link className="room-book" href="/">Find another stay ↗</Link></main>;
}
