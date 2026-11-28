import { Locator } from "@effect/ui/testing";
import { HtmlScene } from "@effect/ui/html/testing";
import { HtmlLocator } from "@effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { AuthRegister, RegisterEvents, RegisterMessage, RegisterView } from "./RegisterView";

const fillValid = <S extends HtmlScene.Steps.Any>(s: S): S =>
  s
    .type(HtmlLocator.label("Username"), "dana")
    .type(HtmlLocator.label("Email"), "dana@example.com")
    .type(HtmlLocator.label("Password"), "long-enough-password")
    .type(HtmlLocator.label("Confirm Password"), "long-enough-password");

it.effect("a valid registration submits the form fields as a Command", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RegisterView, {});
    fillValid(s)
      .click(HtmlLocator.role("button", { name: "Create Account" }))
      .expectExact(
        AuthRegister.make({
          username: "dana",
          email: "dana@example.com",
          password: "long-enough-password",
        }),
      )
      .resolve(AuthRegister, RegisterMessage.Completed({ username: "dana" }))
      .expect(HtmlLocator.role("button", { name: "Create Account" }))
      .toExist()
      .emitted(RegisterEvents.Authenticated({ username: "dana" }));
  }),
);

it.effect("a short password is refused before any Command is issued", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RegisterView, {});
    s.type(HtmlLocator.label("Username"), "dana")
      .type(HtmlLocator.label("Email"), "dana@example.com")
      .type(HtmlLocator.label("Password"), "short")
      .type(HtmlLocator.label("Confirm Password"), "short")
      .click(HtmlLocator.role("button", { name: "Create Account" }))
      .expect(Locator.attr("data-pw", "register-error"))
      .toHaveText("Password must be at least 8 characters")
      .expectNone();
  }),
);

it.effect("mismatched passwords are refused", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RegisterView, {});
    s.type(HtmlLocator.label("Username"), "dana")
      .type(HtmlLocator.label("Email"), "dana@example.com")
      .type(HtmlLocator.label("Password"), "long-enough-password")
      .type(HtmlLocator.label("Confirm Password"), "different-password")
      .click(HtmlLocator.role("button", { name: "Create Account" }))
      .expect(Locator.attr("data-pw", "register-error"))
      .toHaveText("Passwords do not match")
      .expectNone();
  }),
);

it.effect("the link back to sign in emits a navigation", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RegisterView, {});
    s.click(Locator.attr("data-pw", "nav-login")).emitted(
      RegisterEvents.Navigated({ view: "login" }),
    );
  }),
);
