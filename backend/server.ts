import "dotenv/config";
import http from "http";
import app from "./src/app.js";
import { assertAuthConfig } from "./src/config/auth.js";

assertAuthConfig();
const server = http.createServer(app);

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port");
}

server.listen(port, () => {
  console.log(`Server is up and running on port ${port}`);
});
