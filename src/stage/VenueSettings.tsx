import { useState, useEffect } from "react";
import { request } from "./client";
type Login = { id: string; pending?: boolean };
export function VenueSettings({ venue }: { venue?: Login }) {
  const [rows, set] = useState<Login[]>([]);
  const [msg, say] = useState("");
  const [busy, lock] = useState(false);
  const token =
    sessionStorage.getItem(venue ? "venueSession" : "stageAdmin") || "";
  async function load() {
    if (!venue) set((await request({ op: "venueLogins" }, token)).rows);
  }
  useEffect(() => {
    load().catch((e) => say(e.message));
  }, [token]);
  async function change(
    e: React.FormEvent<HTMLFormElement>,
    row: Login,
    op: string,
  ) {
    e.preventDefault();
    const f = e.currentTarget;
    const data = Object.fromEntries(new FormData(f));
    if (data.password !== data.confirm) return say("Passwords do not match.");
    if (
      op !== "approve" &&
      !confirm(
        op === "clearVenue"
          ? "Remove the password and sign out all phones for " + row.id + "?"
          : "Set a password and sign out other phones for " + row.id + "?",
      )
    )
      return;
    lock(true);
    say("");
    try {
      await request({ op, venue: row.id, ...data }, token);
      f.reset();
      say(
        row.id +
          " · " +
          (op === "approve"
            ? "Phone approved"
            : op === "clearVenue"
              ? "Password removed"
              : "Password saved"),
      );
      await load();
    } catch (err) {
      say((err as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <details className="venue-security">
      <summary>
        {venue ? "Settings · Volunteer login" : "Volunteer logins"}
      </summary>
      {!venue && (
        <p>
          Approve only codes shown on a trusted volunteer’s phone. Passwords are
          optional. Setting one replaces phone approval.
        </p>
      )}
      {msg && <p role="status">{msg}</p>}
      {(venue ? [venue] : rows).map((row) => (
        <fieldset disabled={busy} key={row.id}>
          <legend>
            {row.id} · {row.pending ? "Username only" : "Password set"}
          </legend>
          {!venue && row.pending && (
            <form onSubmit={(e) => change(e, row, "approve")}>
              <input
                required
                name="code"
                aria-label={"Approval code for " + row.id}
                inputMode="numeric"
                pattern="[0-9]{8}"
                placeholder="8-digit phone code"
              />
              <button>Approve phone</button>
            </form>
          )}
          {!venue || row.pending ? (
            <form onSubmit={(e) => change(e, row, "venuePassword")}>
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                name="password"
                placeholder="New password · 8+ characters"
              />
              <input
                type="password"
                required
                autoComplete="new-password"
                name="confirm"
                placeholder="Confirm password"
              />
              <button>Set password</button>
            </form>
          ) : (
            <p>Contact the admin to reset your password.</p>
          )}
          {!venue && (
            <form onSubmit={(e) => change(e, row, "clearVenue")}>
              <button className="clear-login">Reset to username only</button>
            </form>
          )}
        </fieldset>
      ))}
    </details>
  );
}

export function PhoneRequest({
  onAccess,
}: {
  onAccess: (token: string) => void;
}) {
  const [pending, set] = useState<{
    code: string;
    device: string;
    venue: string;
  } | null>(null);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  useEffect(() => {
    if (!pending) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const data = await request({
          op: "deviceStatus",
          device: pending.device,
        });
        if (!active) return;
        if (data.approved) {
          active = false;
          onAccess(pending.device);
        } else if (!data.pending) {
          fail("Code expired. Request a new one.");
          set(null);
        } else fail("");
      } catch {
        if (active) fail("Waiting for connection…");
      }
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pending]);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        lock(true);
        fail("");
        try {
          set(
            await request({
              op: "device",
              username: new FormData(e.currentTarget).get("username"),
            }),
          );
        } catch (err) {
          fail((err as Error).message);
        } finally {
          lock(false);
        }
      }}
    >
      <small>VENUE ACCESS</small>
      <h2>Volunteer sign in</h2>
      {pending ? (
        <>
          <p>Show this code to the admin for {pending.venue}.</p>
          <h2>{pending.code}</h2>
          <p>
            Keep this screen open. You’ll sign in automatically after approval.
            Code expires in 10 minutes.
          </p>
        </>
      ) : (
        <>
          <label>
            Username
            <div>
              <input
                autoComplete="username"
                name="username"
                required
                placeholder="venue1"
                autoCapitalize="none"
              />
            </div>
          </label>
          <p>Ask your admin to approve this phone.</p>
          <button disabled={busy} type="submit">
            Continue
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
