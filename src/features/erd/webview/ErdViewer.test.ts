// @vitest-environment happy-dom
import { Locator, TestHost } from "effect/ui/testing";
import { HtmlPlay } from "effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HostChannel } from "../../webview/bridge";
import type { RelayChannel } from "../../webview/relayTransport";
import type { ErdHostMessage } from "../types";
import { ErdViewer } from "./ErdViewer";

/**
 * A host channel that records the viewer's posts and lets the test answer.
 * `reply` is what the host sends inside its handling of a post, before the
 * post returns: the earliest a real host could answer.
 */
const fakeHost = (reply?: typeof ErdHostMessage.Encoded) => {
  const posts: Array<unknown> = [];
  const handlers: Array<(message: typeof ErdHostMessage.Encoded) => void> = [];
  const deliver = (message: typeof ErdHostMessage.Encoded) => {
    for (const handler of handlers) handler(message);
  };
  const channel: RelayChannel<unknown> = {
    post: (message) => {
      posts.push(message);
      if (reply !== undefined) deliver(reply);
    },
    subscribe: (handler) => {
      handlers.push(handler);
      return () => void handlers.splice(handlers.indexOf(handler), 1);
    },
  };
  const send = (message: typeof ErdHostMessage.Encoded) => Effect.sync(() => deliver(message));
  const live = Layer.succeed(HostChannel, channel);
  return { posts, send, live };
};

it.effect("the viewer says it listens, then shows the error the host sends", () =>
  Effect.gen(function* () {
    const host = fakeHost();
    const play = yield* HtmlPlay.make(ErdViewer, {}).pipe(
      Effect.provide(Layer.mergeAll(TestHost.layer(), host.live)),
    );
    yield* play.expect(Locator.text("Loading schema...", { exact: true })).toExist();
    expect(host.posts).toEqual([{ type: "initialized" }]);

    yield* host.send({ type: "error", message: "Failed to load schema: no database" });
    yield* play
      .expect(Locator.attr("data-pw", "erd-error"))
      .toHaveText("Failed to load schema: no database");
  }),
);

it.effect("the viewer gets a reply the host sends while it handles `initialized`", () =>
  Effect.gen(function* () {
    const host = fakeHost({ type: "error", message: "Failed to load schema: no database" });
    const play = yield* HtmlPlay.make(ErdViewer, {}).pipe(
      Effect.provide(Layer.mergeAll(TestHost.layer(), host.live)),
    );
    yield* play
      .expect(Locator.attr("data-pw", "erd-error"))
      .toHaveText("Failed to load schema: no database");
  }),
);
