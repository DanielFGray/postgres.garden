import {
  expect,
  type APIRequestContext,
  type Frame,
  type Locator,
  type Page,
} from "@playwright/test";
import { loadEnv } from "vite";
import type { MailProvider } from "@danielfgray/stompbox/mail";

type User = {
  id: string;
  username: string;
  name: string;
  is_admin: boolean;
  is_verified: boolean;
};

/**
 * The server under test: BASE_URL when set, else the dev server `.env` names.
 * Only the public VITE_ variables are read, so no secret from `.env` reaches
 * the tests, and a live test that needs a key runs only when the shell sets it.
 */
export const BASE_URL =
  process.env.BASE_URL ?? loadEnv("development", process.cwd(), "VITE_").VITE_ROOT_URL;

type LoginOptions = {
  redirectTo?: string;
  username?: string;
  name?: string;
  verified?: boolean;
  password?: string | null;
  orgs?: [[string, string] | [string, string, boolean]];
};

// --- Server Commands ---

type ServerCommandMap = {
  clearTestUsers: { success: true };
  clearRateLimits: { success: true };
  clearTestOrganizations: { success: true };
  createUser: { user: User };
  mailProvider: { provider: MailProvider };
  mailTo: Array<{ to: string[]; subject: string; html: string; text: string }>;
  verifyUser: { success: true };
};

export async function serverCommand<K extends keyof ServerCommandMap>(
  request: APIRequestContext,
  command: K,
  payload?: Record<string, string>,
): Promise<ServerCommandMap[K]> {
  const params = payload ? `?${new URLSearchParams(Object.entries(payload)).toString()}` : "";
  const response = await request.get(`${BASE_URL}/api/testing/${command}${params}`);
  return response.json();
}

/**
 * The link to `path` in the newest mail sent to `to` that has one, as a user
 * finds it in their inbox. The database keeps only a hash of each emailed
 * token, so the mail is the one place a test can read it: the server under
 * test must run with MAIL_PROVIDER=capture (the generated `.env` sets it). The
 * worker sends the mail a moment after the request that queued it, so this
 * waits for it.
 */
export async function mailedLink(
  request: APIRequestContext,
  to: string,
  path: "/verify" | "/reset" | "/settings",
): Promise<string> {
  const pattern = new RegExp(`href="([^"]*${path}#token=[0-9a-f]+)"`);
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const mail = await serverCommand(request, "mailTo", { to });
    const link = mail
      .map(({ html }) => pattern.exec(html)?.[1])
      .findLast((found) => found !== undefined);
    if (link !== undefined) return link;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(
    `No mail to ${to} with a ${path} link. Does the server run with MAIL_PROVIDER=capture?`,
  );
}

// --- Login ---

export async function login(page: Page, payload?: LoginOptions) {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 6);
  const uniqueUsername = payload?.username ?? `test_${timestamp}${random}`;

  const params = new URLSearchParams();
  if (uniqueUsername) params.set("username", uniqueUsername);
  if (payload?.name) params.set("name", payload.name);
  if (payload?.verified !== undefined) params.set("verified", String(payload.verified));
  if (payload?.password) params.set("password", payload.password);
  if (payload?.redirectTo) params.set("redirectTo", payload.redirectTo);
  if (payload?.orgs) params.set("orgs", JSON.stringify(payload.orgs));

  const queryString = params.toString();
  const response = await page.request.get(
    `${BASE_URL}/api/testing/login${queryString ? `?${queryString}` : ""}`,
  );
  expect(response.ok()).toBeTruthy();
  await page.goto(payload?.redirectTo ?? "/", { waitUntil: "domcontentloaded" });

  return { username: uniqueUsername };
}

export async function testingRegister(
  request: APIRequestContext,
  payload: {
    username: string;
    email: string;
    password: string;
    redirectTo?: string;
  },
) {
  const response = await request.post(`${BASE_URL}/api/testing/register`, { data: payload });
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as { username: string };
}

// --- Workbench Helpers ---

export function getPw(page: Page, testId: string): Locator {
  return page.locator(`[data-pw="${testId}"]`);
}

async function ensureWorkbenchPage(page: Page) {
  if (!page.url() || page.url() === "about:blank") {
    await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  }
}

export async function openSignInPanel(page: Page) {
  await ensureWorkbenchPage(page);
  await waitForWorkbench(page);
  const signInItem = page
    .getByRole("button", { name: /account sign in, click to sign in/i })
    .first();
  await signInItem.waitFor({ timeout: 15_000 });
  await signInItem.click();
  return authPanelFrame(page);
}

export function authStatusItem(page: Page) {
  return page
    .getByRole("button", { name: /account .*signed in as .*click for account options/i })
    .first();
}

async function focusAuthTab(page: Page) {
  const authTab = page.getByRole("tab", { name: /^sign in$/i }).first();
  if (await authTab.count()) {
    await authTab.click({ force: true });
  }
}

export async function authPanelFrame(page: Page): Promise<Frame> {
  const deadline = Date.now() + 15_000;

  const frameHasAuthUi = async (frame: Frame) => {
    return Boolean(
      (await frame.locator('[data-pw="auth-panel"]').count()) ||
      (await frame.locator('[data-pw="login-form"]').count()) ||
      (await frame.locator('[data-pw="register-form"]').count()) ||
      (await frame.locator('[data-pw="email-verified"]').count()),
    );
  };

  while (Date.now() < deadline) {
    await focusAuthTab(page);

    const candidateFrames = page
      .frames()
      .filter((frame) => {
        const url = frame.url();
        return url.includes("fake.html") || url.includes("index.html?id=");
      })
      .sort((a, b) => b.url().length - a.url().length);

    for (const frame of candidateFrames) {
      try {
        if (await frameHasAuthUi(frame)) {
          return frame;
        }
      } catch {
        // Keep polling while the webview frame initializes.
      }
    }

    await page.waitForTimeout(200);
  }

  throw new Error("Auth panel frame not found");
}

export async function registerWithPassword(
  page: Page,
  payload?: {
    username?: string;
    email?: string;
    password?: string;
  },
) {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 6);
  const username = payload?.username ?? `test_${timestamp}${random}`;
  const email = payload?.email ?? `${username}@example.com`;
  const password = payload?.password ?? "TestPassword123!";

  const auth = await openSignInPanel(page);
  await auth.locator('[data-pw="login-form"]').waitFor({ timeout: 10_000 });
  await auth.locator('[data-pw="nav-register"]').waitFor({ timeout: 10_000 });
  await auth.locator('[data-pw="nav-register"]').click({ force: true });
  await auth.locator('[data-pw="register-form"]').waitFor({ timeout: 10_000 });
  await auth.locator('[data-pw="register-username-input"]').fill(username);
  await auth.locator('[data-pw="register-email-input"]').fill(email);
  await auth.locator('[data-pw="register-password-input"]').fill(password);
  await auth.locator('[data-pw="register-confirm-password-input"]').fill(password);
  await auth.locator('[data-pw="register-submit-button"]').click();
  await expect(authStatusItem(page)).toContainText(username, { timeout: 15_000 });

  return { username, email, password };
}

export async function loginWithPassword(
  page: Page,
  payload: {
    id: string;
    password: string;
  },
) {
  const auth = await openSignInPanel(page);
  await auth.locator('[data-pw="login-form"]').waitFor({ timeout: 10_000 });
  await auth.locator('[data-pw="login-id-input"]').fill(payload.id);
  await auth.locator('[data-pw="login-password-input"]').fill(payload.password);
  await auth.locator('[data-pw="login-submit-button"]').click();
  return auth;
}

export async function forgotPassword(page: Page, email: string) {
  const auth = await openSignInPanel(page);
  await auth.locator('[data-pw="forgot-password-link"]').click();
  await auth.locator('[data-pw="forgot-password-form"]').waitFor({ timeout: 10_000 });
  await auth.locator('[data-pw="forgot-email-input"]').fill(email);
  await auth.locator('[data-pw="forgot-submit-button"]').click();
  return auth;
}

export async function openAccountSettings(page: Page) {
  await waitForWorkbench(page);
  await authStatusItem(page).click();
  await page.getByRole("option", { name: /account settings/i }).click();
  return accountSettingsFrame(page);
}

async function focusAccountSettingsTab(page: Page) {
  const accountTab = page.getByRole("tab", { name: /^account settings$/i }).first();
  if (await accountTab.count()) {
    await accountTab.click({ force: true });
  }
}

export async function accountSettingsFrame(page: Page): Promise<Frame> {
  const deadline = Date.now() + 15_000;

  while (Date.now() < deadline) {
    await focusAccountSettingsTab(page);

    const candidateFrames = page
      .frames()
      .filter((frame) => {
        const url = frame.url();
        return url.includes("fake.html") || url.includes("index.html?id=");
      })
      .sort((a, b) => b.url().length - a.url().length);

    for (const frame of candidateFrames) {
      try {
        if (await frame.locator('[data-pw="account-settings-root"]').count()) {
          return frame;
        }
      } catch {
        // continue polling during init
      }
    }

    await page.waitForTimeout(200);
  }

  throw new Error("Account settings frame not found");
}

export async function waitForWorkbench(page: Page) {
  await page.locator("#workbench-container").waitFor({ timeout: 30_000 });
  await page.locator("#workbench-container footer.statusbar").waitFor({ timeout: 30_000 });

  return page.locator("#workbench-container");
}

export async function waitForNotification(
  page: Page,
  message: string | RegExp,
  options?: { timeout?: number },
) {
  const locator = page.getByText(message, { exact: typeof message === "string" });
  await expect(locator).toBeVisible({ timeout: options?.timeout ?? 15_000 });
  return locator;
}

export async function createFileFromExplorer(page: Page, fileName: string) {
  await waitForWorkbench(page);
  // The explorer renders its title actions only while the section is hovered.
  // Until then "New File..." is in the DOM with no box to click.
  await page
    .getByRole("button", { name: /Explorer Section:/i })
    .first()
    .hover();
  await page.locator('.codicon-new-file[aria-label^="New File"]').first().click();
  await page.locator('input[aria-label^="Type file name"]').fill(fileName);
  await page.keyboard.press("Enter");
}

export async function openExplorerFile(page: Page, fileName: string) {
  await page.locator(".monaco-list-row").filter({ hasText: fileName }).dblclick();
}

export async function addNotebookCodeCell(page: Page) {
  // A notebook editor that is open but not active keeps its cell toolbars in
  // the DOM, parked thousands of pixels off-screen, so an index into every
  // "Add Code Cell" on the page can pick one no click can reach. The active
  // notebook's own toolbar is the one button that is really there, and it
  // renders a moment after the editor, so wait for it.
  const addCell = page
    .locator(".notebook-toolbar-left")
    .getByRole("button", { name: /Add Code Cell/i })
    .first();
  await addCell.waitFor({ state: "visible", timeout: 10_000 });
  await addCell.click();
}

export async function firstNotebookEditor(page: Page) {
  const editor = page.locator(".cell-editor-container .monaco-editor").last();
  await editor.waitFor({ timeout: 10_000 });
  return editor;
}

export async function runAllNotebookCells(page: Page) {
  await page.getByRole("button", { name: "Run All", exact: true }).click();
}

/**
 * The frame that holds the cell outputs of the notebook opened last.
 *
 * Cell output lives in a VS Code webview, which nests a second iframe, and the
 * renderers build their output inside shadow roots in there, so nothing in the
 * page's own document can see it. One webview exists per open notebook editor,
 * in the order they were opened, so the notebook opened last is the last one.
 */
export function notebookOutputFrame(page: Page) {
  return page
    .locator("iframe.webview")
    .last()
    .contentFrame()
    .locator("#active-frame")
    .contentFrame();
}

/** The table the SQL renderer draws for a cell's result. */
export function notebookResultTable(page: Page) {
  return notebookOutputFrame(page).locator("table.sql-table");
}

// --- Feedback ---

export function feedbackStatusItem(page: Page) {
  return page.getByRole("button", { name: /feedback.*send feedback about/i }).first();
}

async function focusFeedbackTab(page: Page) {
  const feedbackTab = page.getByRole("tab", { name: /^feedback$/i }).first();
  if (await feedbackTab.count()) {
    await feedbackTab.click({ force: true });
  }
}

export async function feedbackPanelFrame(page: Page): Promise<Frame> {
  const deadline = Date.now() + 15_000;

  while (Date.now() < deadline) {
    await focusFeedbackTab(page);

    const candidateFrames = page
      .frames()
      .filter((frame) => {
        const url = frame.url();
        return url.includes("fake.html") || url.includes("index.html?id=");
      })
      .sort((a, b) => b.url().length - a.url().length);

    for (const frame of candidateFrames) {
      try {
        if (await frame.locator('[data-pw="feedback-panel"]').count()) {
          return frame;
        }
      } catch {
        // Keep polling while the webview frame initializes.
      }
    }

    await page.waitForTimeout(200);
  }

  throw new Error("Feedback panel frame not found");
}
