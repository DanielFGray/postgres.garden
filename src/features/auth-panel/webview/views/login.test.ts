import { Locator } from "effect/ui/testing";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { AuthLogin, LoginEvents, LoginMessage, LoginView } from "./LoginView";

it.effect("a sign-in submits the typed fields as a Command and resolves to an auth event", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(LoginView, {});
    s.type(HtmlLocator.label("Email or Username"), "dana")
      .type(HtmlLocator.label("Password"), "secret-password")
      .expect(HtmlLocator.label("Email or Username"))
      .toHaveValue("dana")
      .click(HtmlLocator.role("button", { name: "Sign In" }))
      .expectExact(AuthLogin.make({ id: "dana", password: "secret-password" }))
      .resolve(AuthLogin, LoginMessage.Completed({ username: "dana" }))
      .expect(HtmlLocator.role("button", { name: "Sign In" }))
      .toExist()
      .emitted(LoginEvents.Authenticated({ username: "dana" }));
  }),
);

it.effect("a failed sign-in shows the relay's error message until the next try", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(LoginView, {});
    s.type(HtmlLocator.label("Email or Username"), "dana")
      .type(HtmlLocator.label("Password"), "wrong")
      .click(HtmlLocator.role("button", { name: "Sign In" }))
      .resolve(AuthLogin, LoginMessage.Failed({ message: "Wrong password" }))
      .expect(Locator.attr("data-pw", "login-error"))
      .toHaveText("Wrong password")
      // The busy label is gone.
      .expect(HtmlLocator.role("button", { name: "Sign In" }))
      .toExist()
      // A retry clears the old error while the new request runs.
      .click(HtmlLocator.role("button", { name: "Sign In" }))
      .expect(Locator.attr("data-pw", "login-error"))
      .toBeAbsent()
      .resolve(AuthLogin, LoginMessage.Completed({ username: "dana" }))
      .emitted(LoginEvents.Authenticated({ username: "dana" }));
  }),
);

it.effect("the navigation links emit view changes", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(LoginView, {});
    s.click(Locator.attr("data-pw", "forgot-password-link")).emitted(
      LoginEvents.Navigated({ view: "forgot-password" }),
    );
    const s2 = yield* HtmlScene.make(LoginView, {});
    s2.click(Locator.attr("data-pw", "nav-register")).emitted(
      LoginEvents.Navigated({ view: "register" }),
    );
  }),
);

it.effect("the GitHub button emits a request", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(LoginView, {});
    s.click(Locator.text("Sign in with GitHub")).emitted(LoginEvents.GitHubRequested());
  }),
);
