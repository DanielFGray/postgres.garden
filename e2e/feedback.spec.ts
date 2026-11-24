import { test, expect } from "@playwright/test";
import { feedbackPanelFrame, feedbackStatusItem, login, waitForWorkbench } from "./helpers";

test.describe("feedback", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 1000 });
  });

  test("the status bar link opens the dialog and a submission is accepted", async ({ page }) => {
    await login(page, { verified: true });
    await waitForWorkbench(page);

    const item = feedbackStatusItem(page);
    await item.waitFor({ timeout: 15_000 });
    await item.click();

    const panel = await feedbackPanelFrame(page);
    await panel
      .locator('[data-pw="feedback-message-input"]')
      .fill("The results table clips long identifiers");
    await panel.locator('[data-pw="feedback-category-select"]').selectOption("bug");
    await panel.locator('[data-pw="feedback-contact-input"]').fill("tester@example.com");
    await panel.locator('[data-pw="feedback-submit-button"]').click();

    await expect(panel.locator('[data-pw="feedback-thanks"]')).toBeVisible({ timeout: 10_000 });
  });
});
