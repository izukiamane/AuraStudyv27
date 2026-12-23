// AuraStudy sync server (reference version, no dependencies, Node 18+).
//
// It stores encrypted snapshots. It never receives the sync key, your notes,
// or your lyrics in readable form.
//
//   node server.js                     # listens on :8787, keeps data in ./data
//   PORT=9000 DATA_DIR=/srv/aura node server.js
//
// Put it behind HTTPS (most hosts do this for you) and paste that https:// address
// into AuraStudy under Account and settings > Cloud save.

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const MAX_BODY_BYTES = 20 * 1024 * 1024;
const ROUTE = /^\/v1\/snapshots\/([a-f0-9]{64})$/;

fs.mkdirSync(DATA_DIR, { recursive: true });

function fileFor(id) {
  return path.join(DATA_DIR, `${id}.json`);
}

function loadRecord(id) {
  try {
    return JSON.parse(fs.readFileSync(fileFor(id), "utf8"));
  } catch {
    return null;
  }
}

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function isEnvelope(e) {
  return e && typeof e === "object" && typeof e.salt === "string" && typeof e.iv === "string" && typeof e.data === "string";
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204);

  const match = ROUTE.exec((req.url || "").split("?")[0]);
  if (!match) return send(res, 404, { error: "not found" });
  const id = match[1];

  if (req.method === "GET") {
    const record = loadRecord(id);
    if (!record) return send(res, 404, { error: "no snapshot for this key" });
    return send(res, 200, record);
  }

  if (req.method === "PUT") {
    let body;
    try {
      body = await readJson(req);
    } catch {
      return send(res, 400, { error: "invalid body" });
    }
    if (!body || typeof body.baseRevision !== "number" || !isEnvelope(body.envelope)) {
      return send(res, 400, { error: "invalid body" });
    }

    const current = loadRecord(id);
    const currentRevision = current ? current.revision : 0;
    // Refuse the write if the device was not working from the latest copy.
    if (body.baseRevision !== currentRevision) {
      return send(res, 409, { error: "conflict", revision: currentRevision });
    }

    const record = {
      revision: currentRevision + 1,
      savedAt: new Date().toISOString(),
      envelope: body.envelope,
    };
    const tmp = `${fileFor(id)}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(record));
    fs.renameSync(tmp, fileFor(id));
    return send(res, 200, { revision: record.revision, savedAt: record.savedAt });
  }

  return send(res, 405, { error: "method not allowed" });
});

server.listen(PORT, () => {
  console.log(`AuraStudy sync listening on port ${PORT}, data in ${DATA_DIR}`);
});
