import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import lan from "../desktop/lan.cjs";

test("phone sharing requires a private network", async () => {
  const phone = lan.createRemote("", "", () => []);
  assert.equal((await phone.update("status")).url, undefined);
  await assert.rejects(phone.update("start"), /No private network/);
});

test("mobile link restricts routes, checks commands and rotates on restart", async t => {
  const engine = http.createServer((req, res) => {
    assert.equal(req.headers["x-lenlu-session"], "engine-only");
    res.setHeader("Content-Type","text/plain");
    res.end(req.url);
  });
  engine.listen(0, "127.0.0.1");
  await once(engine, "listening");
  const phone = lan.createRemote("http://127.0.0.1:" + engine.address().port, "engine-only",
    () => [{ address:"127.0.0.1", label:"Test" }]);
  t.after(() => { phone.stop(); engine.close(); });
  const { url } = await phone.update("start");
  assert.equal((await phone.update("status")).url, url);
  assert.equal(await (await fetch(url)).text(), "/remote");
  const origin = new URL(url).origin;
  for (const route of ["/remote","api/remote/events?role=console","api/remote/state","api/health"]) {
    assert.equal((await fetch(new URL(route, url))).status, 404);
  }
  const send = (deck, from = origin) => fetch(new URL("api/remote/command", url), {
    method:"POST", headers:{ "Content-Type":"application/json", Origin:from },
    body:JSON.stringify({ action:"play", deck })
  });
  assert.equal((await send(1)).status, 200);
  assert.equal((await send(2)).status, 400);
  assert.equal((await send(1,"https://example.org")).status, 403);
  assert.equal((await phone.update("stop")).url, undefined);
  await assert.rejects(fetch(url));
  assert.notEqual(new URL((await phone.update("start")).url).pathname, new URL(url).pathname);
});
