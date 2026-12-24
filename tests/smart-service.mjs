// Isolated SMART provider fixture. No real identity or health data. No outbound network requests.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:https";
import { once } from "node:events";
import { randomBytes, createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import { SmartClient } from "../packages/fhir/smart-client.ts";
test("loopback HTTPS SMART discovery, standalone PKCE exchange, scoped read and single-use authorization", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cg-smart-")),
    key = join(dir, "k.pem"),
    cert = join(dir, "c.pem"),
    before = getCACertificates("default");
  const codes = new Map(),
    tokens = new Set();
  const nonce = () => randomBytes(32).toString("hex");
  let root, peer;
  try {
    const exe = "C:/Program Files/Git/usr/bin/openssl.exe";
    assert.equal(
      spawnSync(
        existsSync(exe) ? exe : "openssl",
        [
          "req",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-noenc",
          "-days",
          "1",
          "-subj",
          "/CN=localhost",
          "-addext",
          "subjectAltName=IP:127.0.0.1",
          "-keyout",
          key,
          "-out",
          cert,
        ],
        { windowsHide: true },
      ).status,
      0,
    );
    setDefaultCACertificates([readFileSync(cert, "utf8")]);
    peer = createServer(
      { cert: readFileSync(cert), key: readFileSync(key) },
      async (req, res) => {
        const u = new URL(req.url, root);
        const send = (data, status = 200) => {
          res.writeHead(status, {
            "content-type": "application/json",
            "cache-control": "no-store",
          });
          res.end(JSON.stringify(data));
        };
        if (u.pathname === "/r4/.well-known/smart-configuration")
          return send({
            authorization_endpoint: root + "/authorize",
            token_endpoint: root + "/token",
            code_challenge_methods_supported: ["S256"],
            capabilities: ["launch-standalone", "client-public"],
          });
        if (u.pathname === "/authorize") {
          const q = u.searchParams;
          if (
            q.get("client_id") !== "cg" ||
            q.get("redirect_uri") !== root + "/return" ||
            q.get("code_challenge_method") !== "S256" ||
            q.get("aud") !== root + "/r4" ||
            q.get("scope") !== "launch/patient patient/Patient.r" ||
            !q.get("code_challenge") ||
            !q.get("state")
          )
            return send({}, 400);
          const code = nonce();
          codes.set(code, q.get("code_challenge"));
          res.writeHead(302, {
            location:
              root +
              "/return?" +
              new URLSearchParams({ code, state: q.get("state") }),
          });
          return res.end();
        }
        if (u.pathname === "/token" && req.method === "POST") {
          let body = "";
          for await (const part of req) body += part;
          const q = new URLSearchParams(body),
            expected = codes.get(q.get("code"));
          codes.delete(q.get("code"));
          if (
            q.get("grant_type") !== "authorization_code" ||
            q.get("client_id") !== "cg" ||
            q.get("redirect_uri") !== root + "/return" ||
            !expected ||
            createHash("sha256")
              .update(q.get("code_verifier") || "")
              .digest("base64url") !== expected
          )
            return send({}, 400);
          const token = nonce();
          tokens.add("Bearer " + token);
          return send({
            access_token: token,
            token_type: "Bearer",
            scope: "patient/Patient.r",
            patient: "training",
          });
        }
        if (
          u.pathname === "/r4/Patient/training" &&
          tokens.delete(req.headers.authorization)
        )
          return send({
            resourceType: "Patient",
            active: true,
            id: "training",
            identifier: [{ system: "urn:caregraph:mrn", value: "central-1" }],
          });
        return send({}, 403);
      },
    );
    peer.listen(0, "127.0.0.1");
    await once(peer, "listening");
    root = "https://127.0.0.1:" + peer.address().port;
    const smart = new SmartClient({
      issuer: root + "/r4",
      authorizationOrigin: root,
      redirect: root + "/return",
      patientSystem: "urn:caregraph:mrn",
      client: "cg",
    });
    const launch = async (verifier) => {
      const state = nonce(),
        url = await smart.launch(state, verifier);
      const r = await fetch(url, { redirect: "manual" });
      assert.equal(r.status, 302);
      const callback = new URL(r.headers.get("location"));
      assert.equal(callback.origin, root);
      assert.equal(callback.searchParams.get("state"), state);
      return callback.searchParams.get("code");
    };
    const verifier = nonce(),
      code = await launch(verifier);
    assert.equal(await smart.confirm(code, verifier, "central-1"), true);
    await assert.rejects(smart.confirm(code, verifier, "central-1"));
    assert.equal(
      await smart.confirm(await launch(verifier), verifier, "central-2"),
      false,
    );
    await assert.rejects(
      smart.confirm(await launch(verifier), nonce(), "central-1"),
    );
    assert.equal(tokens.size, 0);
  } finally {
    if (peer) {
      peer.closeAllConnections();
      peer.close();
    }
    setDefaultCACertificates(before);
    for (const path of [key, cert]) if (existsSync(path)) unlinkSync(path);
    rmdirSync(dir);
  }
});
