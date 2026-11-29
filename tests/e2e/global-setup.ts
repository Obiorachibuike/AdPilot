import fs from "node:fs";
import chromiumPkg from "@sparticuz/chromium";

export default async function globalSetup() {
  if (process.env.PLAYWRIGHT_USE_DEFAULT_BROWSER === "1") {
    return;
  }
  process.env.AWS_EXECUTION_ENV = "AWS_Lambda_nodejs20.x";
  if (!fs.existsSync("/tmp/al2023/lib/libnspr4.so") && fs.existsSync("/tmp/chromium")) {
    fs.unlinkSync("/tmp/chromium");
  }
  const chromium =
    (chromiumPkg as unknown as { default?: typeof chromiumPkg }).default ??
    chromiumPkg;
  const execPath = await chromium.executablePath();
  process.env.SPARTICUZ_CHROMIUM_PATH = execPath;
}
