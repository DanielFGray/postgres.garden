import { Locator } from "@effect/ui/testing";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import {
  ResetPasswordCmd,
  ResetPasswordEvents,
  ResetPasswordMessage,
  ResetPasswordView,
} from "./ResetPasswordView";

const TOKEN = "reset-token-123";

it.effect("a deep-linked token is carried by the submitted Command", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ResetPasswordView, { token: TOKEN });
    s.type(HtmlLocator.label("New Password"), "fresh-password-9")
      .type(HtmlLocator.label("Confirm New Password"), "fresh-password-9")
      .click(HtmlLocator.role("button", { name: "Reset Password" }))
      .expectExact(ResetPasswordCmd.make({ token: TOKEN, password: "fresh-password-9" }))
      .resolve(ResetPasswordCmd, ResetPasswordMessage.Completed())
      .expect(Locator.attr("data-pw", "password-reset-success"))
      .toExist();
  }),
);

it.effect("without a deep link the token field is editable", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ResetPasswordView, { token: "" });
    s.type(HtmlLocator.label("Reset Token"), TOKEN)
      .type(HtmlLocator.label("New Password"), "fresh-password-9")
      .type(HtmlLocator.label("Confirm New Password"), "fresh-password-9")
      .click(HtmlLocator.role("button", { name: "Reset Password" }))
      .expectExact(ResetPasswordCmd.make({ token: TOKEN, password: "fresh-password-9" }))
      .resolve(ResetPasswordCmd, ResetPasswordMessage.Completed())
      .expect(Locator.attr("data-pw", "password-reset-success"))
      .toExist();
  }),
);

it.effect("mismatched passwords are refused", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ResetPasswordView, { token: TOKEN });
    s.type(HtmlLocator.label("New Password"), "fresh-password-9")
      .type(HtmlLocator.label("Confirm New Password"), "other-password")
      .click(HtmlLocator.role("button", { name: "Reset Password" }))
      .expect(Locator.attr("data-pw", "reset-password-error"))
      .toHaveText("Passwords do not match")
      .expectNone();
  }),
);

it.effect("back to sign in emits a navigation", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ResetPasswordView, { token: TOKEN });
    s.click(Locator.text("Back to sign in")).emitted(
      ResetPasswordEvents.Navigated({ view: "login" }),
    );
  }),
);
