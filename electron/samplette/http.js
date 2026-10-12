const https = require("https");
const { SAMPLETTE_ORIGIN } = require("./constants");

let sampletteSession = null;

function httpRequest(
  method,
  urlPath,
  { body, headers = {}, cookies = "" } = {}
) {
  return new Promise((resolve, reject) => {
    const data = body != null ? JSON.stringify(body) : null;
    const req = https.request(
      {
        hostname: "samplette.io",
        path: urlPath,
        method,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "*/*",
          Origin: SAMPLETTE_ORIGIN,
          Referer: `${SAMPLETTE_ORIGIN}/`,
          ...(cookies ? { Cookie: cookies } : {}),
          ...(data
            ? {
                "Content-Type": "application/json; charset=utf-8",
                "Content-Length": Buffer.byteLength(data),
                "X-Requested-With": "XMLHttpRequest",
              }
            : {}),
          ...headers,
        },
      },
      (res) => {
        let buf = "";
        res.on("data", (chunk) => {
          buf += chunk;
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: buf,
          });
        });
      }
    );
    req.on("error", reject);
    if (data) {
      req.write(data);
    }
    req.end();
  });
}

function parseSetCookies(setCookie) {
  if (!setCookie) {
    return "";
  }
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list.map((cookie) => cookie.split(";")[0]).join("; ");
}

function metaContent(html, name) {
  const re = new RegExp(
    `<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`,
    "i"
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`,
    "i"
  );
  return (html.match(re) || html.match(re2) || [])[1] || null;
}

async function ensureSampletteSession(force = false) {
  if (!force && sampletteSession?.csrf && sampletteSession?.appVersion) {
    return sampletteSession;
  }
  const home = await httpRequest("GET", "/");
  if (home.status >= 400) {
    throw new Error("Could not reach Samplette");
  }
  sampletteSession = {
    cookies: parseSetCookies(home.headers["set-cookie"]),
    csrf: metaContent(home.body, "csrf-token"),
    appVersion: metaContent(home.body, "app-version"),
  };
  if (!sampletteSession.csrf || !sampletteSession.appVersion) {
    throw new Error("Samplette session tokens missing");
  }
  return sampletteSession;
}

async function samplettePost(urlPath, payload) {
  let session = await ensureSampletteSession();
  const send = () =>
    httpRequest("POST", urlPath, {
      body: payload,
      cookies: session.cookies,
      headers: {
        "X-CSRFToken": session.csrf,
        "App-Version": session.appVersion,
      },
    });

  let response = await send();
  if (response.status === 400 || response.status === 403) {
    session = await ensureSampletteSession(true);
    response = await send();
  }
  if (response.status >= 400) {
    throw new Error(`Samplette request failed (${response.status})`);
  }
  try {
    return JSON.parse(response.body);
  } catch {
    throw new Error("Invalid Samplette response");
  }
}

async function sampletteGet(urlPath) {
  const session = await ensureSampletteSession();
  const response = await httpRequest("GET", urlPath, {
    cookies: session.cookies,
  });
  if (response.status >= 400) {
    throw new Error(`Samplette request failed (${response.status})`);
  }
  return JSON.parse(response.body);
}

module.exports = {
  samplettePost,
  sampletteGet,
};
