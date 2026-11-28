// @entrypoint: vite builds this as auth-panel.js and the panel provider loads
// it into the webview's #root.
import { BrowserHost } from "@effect/ui/html";
import { Cause, Console, Effect, Fiber, Layer } from "effect";
import { vsCodeChannel, webviewApiCaller } from "../../webview/relayTransport";
import { InitializedCmd, GitHubSignInCmd, AuthCompleteCmd } from "./commands";
import { HostBridgeLive } from "./commands";
import { AuthPanel } from "./AuthPanel";
import { LoginViewLayer } from "./views/LoginView";
import { RegisterViewLayer } from "./views/RegisterView";
import { ForgotPasswordViewLayer } from "./views/ForgotPasswordView";
import { ResetPasswordViewLayer } from "./views/ResetPasswordView";
import { VerifyEmailViewLayer } from "./views/VerifyEmailView";
import "./styles.css";

const channel = vsCodeChannel();

const program = Effect.gen(function* () {
  // Vite disposes a module synchronously. Await the previous scope's
  // interruption here so the new mount cannot race the old root's removal.
  const previousCleanup = import.meta.hot?.data.pluginCleanup as Promise<void> | undefined;
  if (previousCleanup) {
    yield* Effect.promise(() => previousCleanup);
  }

  const root = document.getElementById("root");
  if (!root) return yield* Effect.die(new Error("Missing #root element"));

  const commandLayers = Layer.mergeAll(
    LoginViewLayer,
    RegisterViewLayer,
    ForgotPasswordViewLayer,
    ResetPasswordViewLayer,
    VerifyEmailViewLayer,
    InitializedCmd.layer,
    GitHubSignInCmd.layer,
    AuthCompleteCmd.layer,
  );
  return yield* Layer.launch(
    BrowserHost.mount(AuthPanel, {}, root).pipe(
      Layer.provide(
        commandLayers.pipe(
          Layer.provide(
            Layer.mergeAll(
              webviewApiCaller({ feature: "auth-panel-webview", channel }),
              HostBridgeLive(channel),
            ),
          ),
        ),
      ),
    ),
  );
});

const bootFiber = Effect.runFork(
  program.pipe(
    Effect.scoped,
    Effect.tapCause((cause) => Console.error("[auth-panel] Fatal:", Cause.pretty(cause))),
  ),
);

if (import.meta.hot) {
  // Make this a boundary for the Vite plugin below. The next instance waits
  // for this promise before it mounts into the same #root.
  import.meta.hot.accept();
  import.meta.hot.dispose((data) => {
    data.pluginCleanup = Effect.runPromise(Fiber.interrupt(bootFiber));
  });
}
