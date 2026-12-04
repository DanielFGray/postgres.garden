// @entrypoint: vite builds this as account-settings.js and the panel provider
// loads it into the webview's #root.
import { BrowserHost } from "effect/ui/html";
import { Layer } from "effect";
import { launchWebview } from "../../webview/launchWebview";
import { AccountCommandLayers, AccountQueryLayers, AccountSettings } from "./AccountSettings";
import "./styles.css";

launchWebview({
  feature: "account-settings-webview",
  page: (root) =>
    BrowserHost.mount(AccountSettings, {}, root).pipe(
      // provideMerge: the mount's components also read the query services, so
      // the queries stay in the context beside the commands that invalidate them.
      Layer.provide(AccountCommandLayers.pipe(Layer.provideMerge(AccountQueryLayers))),
    ),
});
