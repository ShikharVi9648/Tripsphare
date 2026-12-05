"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Rate = { id: string; name: string; currency: string; nightlyMinorUnits: number };
type Room = { id: string; name: string; capacity: number; sellableUnits: number; rates: Rate[] };
type Property = { id: string; name: string; slug: string; city: string; country_code: string; rooms: Room[] };
type Result<T> = { data?: T; error?: { message?: string } };

export default function HostPage() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [message, setMessage] = useState("Sign in with a property-manager account.");
  const [busy, setBusy] = useState(false);
  const call = useCallback(async <T,>(path: string, method: string, body?: object): Promise<T> => {
    const response = await fetch(`/api/tripsphere/${path}`, {
      method, headers: { ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json() as Result<T>;
    if (!response.ok) throw new Error(result.error?.message ?? "Request could not be completed.");
    return result.data as T;
  }, []);
  const refresh = useCallback(async () => {
    try {
      setProperties(await call<Property[]>("manager/properties", "GET"));
      setSignedIn(true); setMessage("");
    } catch (error) { setSignedIn(false); setMessage(error instanceof Error ? error.message : "Sign in to manage your properties."); }
  }, [call]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function login(form: FormData) {
    setBusy(true); setMessage("");
    try {
      const user = await call<{ user: { role: string } }>("auth/login", "POST", { email: String(form.get("email")), password: String(form.get("password")) });
      if (!["property_manager", "admin"].includes(user.user.role)) throw new Error("This account does not have the property-manager role.");
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Sign in failed."); }
    finally { setBusy(false); }
  }

  async function createProperty(form: FormData) {
    setBusy(true); setMessage("");
    try {
      await call("manager/properties", "POST", {
        name: String(form.get("name")), slug: String(form.get("slug")), city: String(form.get("city")),
        countryCode: String(form.get("countryCode")).toUpperCase(), timezone: String(form.get("timezone")),
        description: String(form.get("description")),
      });
      setMessage("Property created."); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Property could not be created."); }
    finally { setBusy(false); }
  }

  async function createRoom(propertyId: string, form: FormData) {
    setBusy(true); setMessage("");
    try {
      await call(`manager/properties/${propertyId}/room-types`, "POST", { name: String(form.get("name")), capacity: Number(form.get("capacity")), sellableUnits: Number(form.get("sellableUnits")) });
      setMessage("Room type created."); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Room type could not be created."); }
    finally { setBusy(false); }
  }

  async function createRate(roomTypeId: string, form: FormData) {
    setBusy(true); setMessage("");
    try {
      await call(`manager/room-types/${roomTypeId}/rates`, "POST", { name: String(form.get("name")), currency: String(form.get("currency")).toUpperCase(), nightlyMinorUnits: Number(form.get("nightlyMinorUnits")) });
      setMessage("Rate plan created. It is available to traveler search."); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Rate plan could not be created."); }
    finally { setBusy(false); }
  }

  async function signOut() { await fetch("/api/tripsphere/auth/logout", { method: "POST" }); setSignedIn(false); setProperties([]); setMessage("You are signed out."); }

  return <main className="host-page"><header className="topbar"><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link><Link className="host-link" href="/">Traveler site</Link></header><section className="host-content"><p className="eyebrow">TRIPSPHERE FOR HOSTS</p><h1>Manage your stays.</h1><p>Keep property details, room capacity, and nightly rates up to date.</p>{message && <div className="notice" role="status">{message}</div>}
    {!signedIn ? <form className="host-form" action={(data) => void login(data)}><h2>Property-manager sign in</h2><label>Email<input type="email" name="email" autoComplete="username" required/></label><label>Password<input type="password" name="password" autoComplete="current-password" required/></label><button disabled={busy}>Sign in</button><small>Local demo: demo-manager@example.test / demo-manager-password-12</small></form> : <><div className="host-section-head"><h2>Your properties</h2><button type="button" onClick={() => void signOut()}>Sign out</button></div>{properties.map((property) => <article key={property.id} className="host-property"><div><p className="eyebrow">{property.city}, {property.country_code}</p><h3>{property.name}</h3><p>/{property.slug}</p></div><h4>Rooms</h4>{property.rooms.map((room) => <section key={room.id} className="host-room"><strong>{room.name}</strong><span>Capacity {room.capacity} · {room.sellableUnits} sellable</span>{room.rates.map((rate) => <p key={rate.id}>{rate.name} · {rate.currency} {rate.nightlyMinorUnits} minor units / night</p>)}<form action={(data) => void createRate(room.id, data)} className="host-inline-form"><input name="name" aria-label="Rate plan name" placeholder="Rate plan name" required/><input name="currency" aria-label="Currency" placeholder="USD" minLength={3} maxLength={3} required/><input name="nightlyMinorUnits" aria-label="Nightly price in minor units" type="number" min="0" placeholder="Nightly price (minor units)" required/><button disabled={busy}>Add rate</button></form></section>)}<form action={(data) => void createRoom(property.id, data)} className="host-inline-form"><input name="name" aria-label="Room type name" placeholder="Room type name" required/><input name="capacity" aria-label="Room capacity" type="number" min="1" max="16" defaultValue="2" required/><input name="sellableUnits" aria-label="Sellable units" type="number" min="1" max="1000" defaultValue="1" required/><button disabled={busy}>Add room</button></form></article>)}<form className="host-form" action={(data) => void createProperty(data)}><h2>Add a property</h2><label>Property name<input name="name" required maxLength={160}/></label><label>URL slug<input name="slug" placeholder="my-coastal-hotel" pattern="[a-z0-9]+(-[a-z0-9]+)*" required maxLength={160}/></label><label>City<input name="city" required maxLength={100}/></label><label>Country code<input name="countryCode" placeholder="IN" pattern="[A-Za-z]{2}" required/></label><label>Time zone<input name="timezone" placeholder="Asia/Kolkata" required maxLength={64}/></label><label>Description<textarea name="description" maxLength={2000}/></label><button disabled={busy}>Create property</button></form></>}
  </section></main>;
}
