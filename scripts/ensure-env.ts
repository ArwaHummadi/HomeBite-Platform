// Local setup helper (runs before `npm run dev` and `npm start`): creates .env from .env.example on
// the first run, fills the two random secrets when they are empty, and adds APP_ENV=development to
// an older .env that does not have it yet. It never changes a value that is already set.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = path.resolve(__dirname, "..");
const envPath = path.join(root, ".env");
const examplePath = path.join(root, ".env.example");

const secret = () => crypto.randomBytes(32).toString("hex");

// On Railway (and inside the Docker image, which has no .env.example) the service variables are the
// settings: no .env is created there, because its local defaults would fill every variable that is
// not set on the service.
const hosted = !!process.env.RAILWAY_ENVIRONMENT || !fs.existsSync(examplePath);

if (hosted) {
  // nothing to create
} else if (!fs.existsSync(envPath)) {
  let text = fs.readFileSync(examplePath, "utf8");
  text = text.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret()}`);
  text = text.replace(/^FILE_SIGNING_SECRET=.*$/m, `FILE_SIGNING_SECRET=${secret()}`);
  fs.writeFileSync(envPath, text);
  console.log("[env] created .env with generated secrets (APP_ENV=development)");
} else {
  let text = fs.readFileSync(envPath, "utf8");
  let changed = false;
  for (const key of ["SESSION_SECRET", "FILE_SIGNING_SECRET"]) {
    if (new RegExp(`^${key}=\\s*$`, "m").test(text)) {
      text = text.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${secret()}`);
      changed = true;
    }
  }
  if (!/^APP_ENV=/m.test(text)) {
    text = `# Platform environment: development | test | production (see .env.example)\nAPP_ENV=development\n\n${text}`;
    changed = true;
    console.log("[env] added APP_ENV=development to .env");
  }
  if (changed) {
    fs.writeFileSync(envPath, text);
    console.log("[env] updated .env");
  }
}
// Uploaded files of the local storage provider (mail, audit and error logs are in the database).
for (const dir of ["data/uploads/public", "data/uploads/private"]) {
  fs.mkdirSync(path.join(root, dir), { recursive: true });
}
