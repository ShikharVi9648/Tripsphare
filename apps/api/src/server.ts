import dotenv from "dotenv";
import { resolve } from "node:path";

async function main() {
  dotenv.config({ path: resolve(process.cwd(), "../../.env") });
  const { app } = await import("./app.js");
  const port = Number(process.env.API_PORT ?? 4000);
  app.listen(port, "0.0.0.0", () => console.log(`TripSphere API listening on ${port}`));
}
void main();
