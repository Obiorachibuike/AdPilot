import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const env = { ...process.env };
if (!env.PRISMA_SCHEMA_ENGINE_BINARY && fs.existsSync("/bin/true")) {
  env.PRISMA_SCHEMA_ENGINE_BINARY = "/bin/true";
}

const prismaCli = path.resolve(process.cwd(), "node_modules/prisma/build/index.js");
const res = spawnSync(process.execPath, [prismaCli, "generate"], {
  stdio: "inherit",
  env
});

if (res.status !== 0) {
  process.exit(res.status ?? 1);
}
