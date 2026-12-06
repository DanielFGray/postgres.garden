// @entrypoint: vite builds this as playground-view.js and the view provider
// loads it into the webview's #root.
import { BrowserHost } from "effect/ui/html";
import { Layer } from "effect";
import { launchWebview } from "../../../webview/launchWebview";
import {
  DeletePlayground,
  ForkPlayground,
  LoadPlaygrounds,
  OpenPlaygroundCmd,
  PlaygroundListView,
  ReloadPlaygrounds,
  ToggleStar,
} from "./PlaygroundListView";
import "./styles.css";

launchWebview({
  feature: "playground-list-webview",
  page: (root) =>
    BrowserHost.mount(PlaygroundListView, {}, root).pipe(
      Layer.provide(
        Layer.mergeAll(
          OpenPlaygroundCmd.layer,
          LoadPlaygrounds.layer,
          ForkPlayground.layer,
          DeletePlayground.layer,
          ToggleStar.layer,
          ReloadPlaygrounds.layer,
        ),
      ),
    ),
});
