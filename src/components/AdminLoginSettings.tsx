import { useState } from "react";
import { KeyRound } from "lucide-react";
import { request } from "../stage/client";

export function AdminLoginSettings({
  username,
  onSaved,
}: {
  username: string;
  onSaved: (name: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const input =
    "block w-full mt-1 p-3 text-base rounded-xl border border-[#d8dede] focus:outline-[#662d91] font-normal";
  return (
    <form
      className="max-w-2xl bg-white rounded-2xl border border-[#e2e8e4] p-5 mb-6 space-y-4 text-sm text-[#231F20]"
      onChange={() => {
        setSaved(false);
        setError("");
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = e.currentTarget,
          data = new FormData(f);
        setSaved(false);
        if (data.get("password") !== data.get("repeat"))
          return setError("New passwords do not match.");
        const token = sessionStorage.getItem("stageAdmin");
        if (!token)
          return setError("Sign out and sign in again as administrator.");
        setBusy(true);
        setError("");
        try {
          const result = await request(
            {
              op: "credentials",
              username: String(data.get("username")).trim(),
              current: data.get("current"),
              password: data.get("password"),
            },
            token,
          );
          if (typeof result.username !== "string")
            throw Error("Could not confirm the update.");
          f.reset();
          onSaved(result.username);
          setSaved(true);
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Unable to update login.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <KeyRound color="#662d91" size={22} />
        Admin login
      </h2>
      <p>
        Change your username, password or both. Leave both new password fields
        blank to keep your password.
      </p>
      <fieldset
        disabled={busy}
        className="grid sm:grid-cols-2 gap-4 font-semibold min-w-0"
      >
        <label>
          Username
          <input
            key={username}
            className={input}
            name="username"
            autoComplete="username"
            required
            defaultValue={username}
            maxLength={160}
            autoCapitalize="none"
          />
        </label>
        <label>
          Current password
          <input
            type="password"
            className={input}
            name="current"
            autoComplete="current-password"
            required
          />
        </label>
        <label>
          New password
          <input
            type="password"
            className={input}
            name="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={512}
            placeholder="At least 8 characters"
          />
        </label>
        <label>
          Confirm new password
          <input
            type="password"
            className={input}
            name="repeat"
            autoComplete="new-password"
            maxLength={512}
          />
        </label>
      </fieldset>
      <p className="text-xs text-gray-600">
        Saving signs out other Stage Control sessions for this admin account.
      </p>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-green-800">
          Admin login updated. Use your new details next time you sign in.
        </p>
      )}
      <button
        disabled={busy}
        className="rounded-xl px-5 py-3 font-bold bg-[#662d91] text-white disabled:opacity-60"
      >
        {busy ? "Saving…" : "Save login changes"}
      </button>
    </form>
  );
}
