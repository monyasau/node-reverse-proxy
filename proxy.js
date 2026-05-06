import http from "http";
import https from "https";
import { URL } from "url";

const TARGET_URL = process.env.TARGET_URL;
const PORT = process.env.PORT || 3000;

if (!TARGET_URL) {
  console.error("ERROR: TARGET_URL environment variable is required.");
  console.error("Example: TARGET_URL=https://example.com node proxy.js");
  process.exit(1);
}

const target = new URL(TARGET_URL);
const isHttps = target.protocol === "https:";
const targetPort = target.port || (isHttps ? 443 : 80);
const transport = isHttps ? https : http;

console.log(`Proxying → ${target.origin}`);

const server = http.createServer((clientReq, clientRes) => {
  const options = {
    hostname: target.hostname,
    port: targetPort,
    path: clientReq.url,
    method: clientReq.method,
    headers: {
      ...clientReq.headers,
      host: target.host,
      "x-forwarded-for":
        clientReq.headers["x-forwarded-for"] ||
        clientReq.socket.remoteAddress,
      "x-forwarded-proto": "http",
      "x-real-ip": clientReq.socket.remoteAddress,
    },
  };

  const proxyReq = transport.request(options, (proxyRes) => {
    const responseHeaders = { ...proxyRes.headers };

    if (responseHeaders["set-cookie"]) {
      responseHeaders["set-cookie"] = responseHeaders["set-cookie"].map((c) =>
        c.replace(/Domain=[^;]+;?/gi, "")
      );
    }

    clientRes.writeHead(proxyRes.statusCode, responseHeaders);
    proxyRes.pipe(clientRes, { end: true });
  });

  proxyReq.on("error", (err) => {
    console.error("Proxy request error:", err.message);
    if (!clientRes.headersSent) {
      clientRes.writeHead(502);
      clientRes.end("Bad Gateway");
    }
  });

  clientReq.pipe(proxyReq, { end: true });
});

server.on("upgrade", (clientReq, clientSocket, head) => {
  const wsOptions = {
    hostname: target.hostname,
    port: targetPort,
    path: clientReq.url,
    method: "GET",
    headers: {
      ...clientReq.headers,
      host: target.host,
    },
  };

  const proxyReq = transport.request(wsOptions);

  proxyReq.on("upgrade", (proxyRes, proxySocket) => {
    proxySocket.pipe(clientSocket);
    clientSocket.pipe(proxySocket);

    clientSocket.on("error", () => proxySocket.destroy());
    proxySocket.on("error", () => clientSocket.destroy());
  });

  proxyReq.on("error", (err) => {
    console.error("WS proxy error:", err.message);
    clientSocket.destroy();
  });

  proxyReq.end();
});

server.listen(PORT, () => {
  console.log(`Proxy listening on port ${PORT}`);
});