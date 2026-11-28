import { Locator } from "@effect/ui/testing";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import {
  ForgotPasswordCmd,
  ForgotPasswordEvents,
  ForgotPasswordMessage,
  ForgotPasswordView,
} from "./ForgotPasswordView";

it.effect("a submitted email resolves to the check-your-email screen", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ForgotPasswordView, {});
    s.type(HtmlLocator.label("Email"), "dana@example.com")
      .click(HtmlLocator.role("button", { name: "Send Reset Link" }))
      .expectExact(ForgotPasswordCmd.make({ email: "dana@example.com" }))
      .resolve(ForgotPasswordCmd, ForgotPasswordMessage.Completed())
      .expect(Locator.attr("data-pw", "forgot-password-sent"))
      .toExist();
  }),
);

it.effect("a failed send shows the relay's error and keeps the form", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ForgotPasswordView, {});
    s.type(HtmlLocator.label("Email"), "dana@example.com")
      .click(HtmlLocator.role("button", { name: "Send Reset Link" }))
      .resolve(ForgotPasswordCmd, ForgotPasswordMessage.Failed({ message: "Too many requests" }))
      .expect(Locator.attr("data-pw", "forgot-password-error"))
      .toHaveText("Too many requests")
      .expect(HtmlLocator.label("Email"))
      .toHaveValue("dana@example.com");
  }),
);

it.effect("back to sign in emits a navigation", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ForgotPasswordView, {});
    s.click(Locator.text("Back to sign in")).emitted(
      ForgotPasswordEvents.Navigated({ view: "login" }),
    );
  }),
);
