// @entrypoint: VS Code calls the webview message and lifecycle callbacks.
import * as vscode from "vscode";
import { Effect, Fiber } from "effect";
import * as S from "effect/Schema";
import { getMermaidERD, type ERDQueryClient } from "./query.js";
import { ErdFailed, ErdHostMessage, ErdLoaded } from "./types";
import { WebviewInitialized } from "../webview/webviewProtocol";
import { buildWebviewHtml } from "../webview/hostBridge";

export class ERDPanelProvider {
  public static readonly viewType = "erdViewer.panel";
  private static panel: ERDPanelProvider | undefined;

  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private _disposables: vscode.Disposable[] = [];
  private _pgliteService: ERDQueryClient;

  private static _refreshFiber: Fiber.Fiber<void, never> | undefined;

  public static refresh() {
    if (ERDPanelProvider._refreshFiber) {
      Effect.runFork(Fiber.interrupt(ERDPanelProvider._refreshFiber));
    }
    ERDPanelProvider._refreshFiber = Effect.runFork(
      Effect.sleep("300 millis").pipe(
        Effect.andThen(() =>
          ERDPanelProvider.panel ? ERDPanelProvider.panel._loadERD() : Effect.void,
        ),
      ),
    );
  }

  public static createOrShow(extensionUri: vscode.Uri, pgliteService: ERDQueryClient) {
    // Check if we already have a panel
    if (ERDPanelProvider.panel) {
      ERDPanelProvider.panel._panel.reveal();
      return;
    }

    // Create new panel in a split
    const panel = vscode.window.createWebviewPanel(
      ERDPanelProvider.viewType,
      "Entity Relationship Diagram",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, "src", "webview-dist")],
        retainContextWhenHidden: true,
      },
    );

    const provider = new ERDPanelProvider(panel, extensionUri, pgliteService);
    ERDPanelProvider.panel = provider;
  }

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    pgliteService: ERDQueryClient,
  ) {
    this._panel = panel;
    this._extensionUri = extensionUri;
    this._pgliteService = pgliteService;

    // Set initial HTML
    this._panel.webview.html = this._getHtmlForWebview(this._panel.webview);

    // Handle dispose
    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    // The viewer says it is listening before the host sends the diagram, so
    // the first load cannot reach a webview whose script has not run yet.
    this._panel.webview.onDidReceiveMessage(
      (message) =>
        Effect.runFork(
          S.decodeUnknownEffect(WebviewInitialized)(message).pipe(
            Effect.andThen(() => this._loadERD()),
            Effect.catchCause(Effect.logError),
          ),
        ),
      null,
      this._disposables,
    );
  }

  private _loadERD(): Effect.Effect<void> {
    return getMermaidERD(this._pgliteService).pipe(
      Effect.flatMap((mermaidCode) => this._post(new ErdLoaded({ type: "load", mermaidCode }))),
      Effect.catch((error) =>
        Effect.logError("Failed to load ERD:", error).pipe(
          Effect.andThen(() =>
            this._post(
              new ErdFailed({
                type: "error",
                message: `Failed to load schema: ${error.cause instanceof Error ? error.cause.message : String(error.cause)}`,
              }),
            ),
          ),
        ),
      ),
    );
  }

  private _post(message: typeof ErdHostMessage.Type): Effect.Effect<void> {
    return S.encodeEffect(ErdHostMessage)(message).pipe(
      Effect.flatMap((encoded) => Effect.promise(() => this._panel.webview.postMessage(encoded))),
      Effect.catchCause(Effect.logError),
    );
  }

  public dispose() {
    ERDPanelProvider.panel = undefined;
    this._panel.dispose();

    while (this._disposables.length) {
      const disposable = this._disposables.pop();
      if (disposable) {
        disposable.dispose();
      }
    }
  }

  private _getHtmlForWebview(webview: vscode.Webview) {
    return buildWebviewHtml({
      webview,
      extensionUri: this._extensionUri,
      title: "Entity Relationship Diagram",
      styles: ["src/webview-dist/postgres-garden.css"],
      scripts: ["src/webview-dist/erd-viewer.js"],
    });
  }
}
