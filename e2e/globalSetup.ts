import { request } from "@playwright/test";
import { BASE_URL, serverCommand } from "./helpers";

/**
 * Clears the users and the rate-limit counts left behind by earlier runs, once,
 * before any worker starts. Every run calls from one address, so old counts
 * would refuse the forgot-password and login steps of a later run.
 *
 * Refuses to run unless the server keeps mail in memory. Sending it would need
 * a real account, and the mail-dependent tests could not read the tokens back
 * from a capture that is not there.
 *
 * The reset is global: it deletes every user whose name starts with "test" and
 * every session in Valkey. Run from a `beforeAll`, which Playwright runs once
 * per worker and again after a worker restarts, it logs out the users the other
 * workers are in the middle of using. Here it cannot.
 */
export default async function globalSetup() {
  const context = await request.newContext();
  let provider: string;
  try {
    ({ provider } = await serverCommand(context, "mailProvider"));
  } catch {
    throw new Error(
      `The e2e suite could not reach the testing API at ${BASE_URL}. ` +
        "Start the dev server (`bun run dev:server`) before running the suite.",
    );
  }
  if (provider !== "capture") {
    throw new Error(
      `The server at ${BASE_URL} keeps mail with "${String(provider)}"; the e2e suite needs ` +
        "MAIL_PROVIDER=capture. `bun run init` resets the generated .env to it; restart " +
        "the dev server after changing .env, then run the suite again.",
    );
  }
  await serverCommand(context, "clearTestUsers");
  await serverCommand(context, "clearRateLimits");
  await context.dispose();
}
