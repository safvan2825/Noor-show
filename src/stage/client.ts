export async function request(body: object, token = "") {
  const r = await fetch("/api/stage", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  const data = await r
    .json()
    .catch(() => ({ error: "Stage server unavailable" }));
  if (!r.ok)
    throw Object.assign(Error(data.error || "Stage request failed"), {
      status: r.status,
      unconfigured: data.unconfigured,
    });
  return data;
}
