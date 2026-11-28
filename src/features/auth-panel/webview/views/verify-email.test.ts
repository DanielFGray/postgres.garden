import { Locator } from "@effect/ui/testing";
import { HtmlScene } from "@effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import {
  VerifyEmailCmd,
  VerifyEmailEvents,
  VerifyEmailMessage,
  VerifyEmailView,
} from "./VerifyEmailView";

it.effect("a token from the deep link verifies once on mount", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(VerifyEmailView, { token: "verify-token-1" });
    // init issued the verify call before any interaction.
    s.expectExact(VerifyEmailCmd.make({ token: "verify-token-1" }))
      .resolve(VerifyEmailCmd, VerifyEmailMessage.Completed())
      .expect(Locator.attr("data-pw", "email-verified"))
      .toExist()
      .click(Locator.text("Continue"))
      .emitted(VerifyEmailEvents.Navigated({ view: "login" }));
  }),
);

it.effect("a failed verification shows the failure view", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(VerifyEmailView, { token: "expired" });
    s.expectExact(VerifyEmailCmd.make({ token: "expired" }))
      .resolve(VerifyEmailCmd, VerifyEmailMessage.Failed({ message: "Token expired" }))
      .expect(Locator.attr("data-pw", "email-verification-failed"))
      .toHaveText("Token expired");
  }),
);

it.effect("without a token the view stays idle", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(VerifyEmailView, { token: "" });
    s.expect(Locator.text("Check your inbox for a verification link."))
      .toExist()
      .click(Locator.text("Back to sign in"))
      .emitted(VerifyEmailEvents.Navigated({ view: "login" }));
  }),
);
