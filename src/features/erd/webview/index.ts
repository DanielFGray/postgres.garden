// @entrypoint: vite builds this as erd-viewer.js and the panel provider
// loads it into the webview's #root.
import { BrowserHost } from "effect/ui/html";
import { Layer } from "effect";
import { launchWebview } from "../../webview/launchWebview";
import { ErdViewer, InitializedCmd } from "./ErdViewer";
import "./styles.css";

launchWebview({
  feature: "erd-viewer-webview",
  page: (root) => BrowserHost.mount(ErdViewer, {}, root).pipe(Layer.provide(InitializedCmd.layer)),
});
