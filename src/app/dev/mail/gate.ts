// The mail viewer is a local development tool only (APP_ENV=development). It shows every kept
// e-mail, including password reset links, so in test and production its routes answer 404.
// In test the inbox moves into the Test Lab, behind its key.
import { appEnv } from "@/server/env";

export function devMailEnabled(): boolean {
  return appEnv() === "development";
}
