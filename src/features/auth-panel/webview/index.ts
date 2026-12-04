// @entrypoint: vite builds this as auth-panel.js and the panel provider loads
// it into the webview's #root.
import { BrowserHost } from "effect/ui/html";
import { Layer } from "effect";
import { launchWebview } from "../../webview/launchWebview";
import { InitializedCmd, GitHubSignInCmd, AuthCompleteCmd } from "./commands";
import { AuthPanel } from "./AuthPanel";
import { LoginViewLayer } from "./views/LoginView";
import { RegisterViewLayer } from "./views/RegisterView";
import { ForgotPasswordViewLayer } from "./views/ForgotPasswordView";
import { ResetPasswordViewLayer } from "./views/ResetPasswordView";
import { VerifyEmailViewLayer } from "./views/VerifyEmailView";
import "./styles.css";

launchWebview({
  feature: "auth-panel-webview",
  page: (root) =>
    BrowserHost.mount(AuthPanel, {}, root).pipe(
      Layer.provide(
        Layer.mergeAll(
          LoginViewLayer,
          RegisterViewLayer,
          ForgotPasswordViewLayer,
          ResetPasswordViewLayer,
          VerifyEmailViewLayer,
          InitializedCmd.layer,
          GitHubSignInCmd.layer,
          AuthCompleteCmd.layer,
        ),
      ),
    ),
});
