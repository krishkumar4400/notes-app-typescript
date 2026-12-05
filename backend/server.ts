import "dotenv/config";
import http from "http";
import app from "./src/app.js";

const server = http.createServer(app);

const port = process.env.PORT;

server.listen(port, () => {
  console.log(`Server is up and running on port ${port}`);
});
