import { createServer } from "node:http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";

const app = createApp();
const server = createServer(app);

server.listen(env.PORT, env.HOST, () => {
  console.log(`full-proxzy listening at http://${env.HOST}:${env.PORT}`);
});
