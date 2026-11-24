// @entrypoint: VS Code calls the webview message callback.
import * as vscode from "vscode";
import { Effect, Match } from "effect";
import * as S from "effect/Schema";
import {
  FeedbackHostMessage,
  FeedbackWebviewMessage,
  SubmitAccepted,
  SubmitRefused,
  type FeedbackForm,
} from "./types";
import { buildWebviewHtml } from "../webview/hostBridge";

/** What the panel needs to do its one job: send a form and hear the answer. */
export interface FeedbackPanelDeps {
  /** Fails with the error the call failed with; the panel reads its message. */
  readonly submit: (form: FeedbackForm) => Effect.Effect<void, Error>;
}

export class FeedbackPanelProvider {
  public static readonly viewType = "feedback.editor";
  private static instance: FeedbackPanelProvider | undefined;

  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private readonly _deps: FeedbackPanelDeps;
  private _disposables: vscode.Disposable[] = [];

  public static createOrShow(extensionUri: vscode.Uri, deps: FeedbackPanelDeps) {
    if (FeedbackPanelProvider.instance) {
      FeedbackPanelProvider.instance._panel.reveal();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      FeedbackPanelProvider.viewType,
      "Feedback",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [
          vscode.Uri.joinPath(extensionUri, "src", "webview-dist"),
          vscode.Uri.joinPath(extensionUri, "node_modules", "@vscode", "codicons", "dist"),
        ],
        retainContextWhenHidden: true,
      },
    );

    FeedbackPanelProvider.instance = new FeedbackPanelProvider(panel, extensionUri, deps);
  }

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    deps: FeedbackPanelDeps,
  ) {
    this._panel = panel;
    this._extensionUri = extensionUri;
    this._deps = deps;

    this._panel.webview.html = this._getHtmlForWebview(this._panel.webview);
    this._panel.iconPath = new vscode.ThemeIcon("feedback");

    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    this._panel.webview.onDidReceiveMessage(
      (message) => {
        void Effect.runPromise(
          S.decodeUnknownEffect(FeedbackWebviewMessage)(message).pipe(
            Effect.flatMap((decoded) => this._handleMessage(decoded)),
            Effect.catchCause(Effect.logError),
          ),
        );
      },
      null,
      this._disposables,
    );
  }

  private _handleMessage(message: typeof FeedbackWebviewMessage.Type) {
    return Match.value(message).pipe(
      Match.discriminator("type")("initialized", () => Effect.void),
      Match.discriminator("type")("feedback-submit", ({ message, category, contact, honeypot }) =>
        this._submit({ message, category, contact, honeypot }),
      ),
      Match.exhaustive,
    );
  }

  /**
   * Sends one form and reports the outcome. A failure the caller cannot read
   * becomes the refusal the webview shows, so the sender knows the report did
   * not land.
   */
  private _submit(form: FeedbackForm) {
    const reply = (message: typeof FeedbackHostMessage.Type) =>
      S.encodeEffect(FeedbackHostMessage)(message).pipe(
        Effect.flatMap((encoded) => Effect.promise(() => this._panel.webview.postMessage(encoded))),
        Effect.catchCause(Effect.logError),
      );

    return this._deps.submit(form).pipe(
      Effect.andThen(() => reply(new SubmitAccepted({ type: "submit-accepted" }))),
      Effect.catch((error) =>
        reply(
          new SubmitRefused({
            type: "submit-refused",
            message: error instanceof Error ? error.message : "The report could not be sent.",
          }),
        ),
      ),
    );
  }

  public dispose() {
    FeedbackPanelProvider.instance = undefined;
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
      title: "Feedback",
      styles: [
        "src/webview-dist/postgres-garden.css",
        "node_modules/@vscode/codicons/dist/codicon.css",
      ],
      scripts: ["src/webview-dist/feedback-panel.js"],
    });
  }
}
