// Only the status ID crosses the navigation. Discard the message and tracking parameters.
function sharedStatus(values) {
  const ids = new Set();
  for (const value of values) {
    if (typeof value !== "string") continue;
    for (const match of value.matchAll(/(?:^|\s)https:\/\/(?:(?:mobile|www)\.)?(?:x|twitter)\.com\/(?:\w{1,15}|i\/web)\/status\/([1-9]\d{0,19})(?:\/(?:photo|video)\/\d+)?\/?(?=$|[?#\s])/gi)) {
      ids.add(match[1]);
    }
  }
  return ids.size === 1 ? [...ids][0] : null;
}

async function receiveShare(event) {
  const request = event.request;
  const home = self.registration.scope;
  const invalid = () => Response.redirect(home + "#share-x=invalid", 303);
  // Reject form submissions from web pages. A share launch has no initiating page.
  const site = request.headers.get("Sec-Fetch-Site");
  if (request.mode !== "navigate" || event.clientId || request.referrer ||
      (site && site !== "none") || Number(request.headers.get("Content-Length")) > 65536) return invalid();
  try {
    const data = await request.formData();
    const id = sharedStatus(["url", "text", "title"].map(key => data.get(key)));
    if (!id) return invalid();
    const token = crypto.randomUUID();
    const cache = await caches.open("yojohan-share-v1");
    await cache.put(home + "receive-x/" + token, Response.json({id, time: Date.now()}));
    return Response.redirect(home + "#share-x=" + token, 303);
  } catch {
    return invalid();
  }
}
