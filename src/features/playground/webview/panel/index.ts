// @entrypoint: vite builds this as playground-panel.js and the panel provider
// loads it into the webview's #root.
import { BrowserHost } from "effect/ui/html";
import { Layer } from "effect";
import { launchWebview } from "../../../webview/launchWebview";
import {
  InitializedCmd,
  OpenPlaygroundCmd,
  LoadPlayground,
  SavePlayground,
  ToggleStar,
  ForkPlayground,
  StatusTimer,
  PlaygroundEditorPanel,
} from "./PlaygroundEditorPanel";
import "./styles.css";

launchWebview({
  feature: "playground-panel-webview",
  page: (root) =>
    BrowserHost.mount(PlaygroundEditorPanel, {}, root).pipe(
      Layer.provide(
        Layer.mergeAll(
          InitializedCmd.layer,
          OpenPlaygroundCmd.layer,
          LoadPlayground.layer,
          SavePlayground.layer,
          ToggleStar.layer,
          ForkPlayground.layer,
          StatusTimer.layer,
        ),
      ),
    ),
});
