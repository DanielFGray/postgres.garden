// @entrypoint: vite builds this as feedback-panel.js and the panel provider
// loads it into the webview's #root.
import { BrowserHost } from "effect/ui/html";
import { Layer } from "effect";
import { launchWebview } from "../../webview/launchWebview";
import { FeedbackPanel, InitializedCmd, SubmitCmd } from "./FeedbackPanel";
import "./styles.css";

launchWebview({
  feature: "feedback-panel-webview",
  page: (root) =>
    BrowserHost.mount(FeedbackPanel, {}, root).pipe(
      Layer.provide(Layer.mergeAll(InitializedCmd.layer, SubmitCmd.layer)),
    ),
});
