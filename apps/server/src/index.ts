import { buildApp } from "./app.js";
import { env } from "./lib/env.js";

const app = await buildApp({ logger: true });
await app.listen({ port: env.port, host: "0.0.0.0" });
