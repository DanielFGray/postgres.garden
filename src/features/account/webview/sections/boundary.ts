// The load/error chrome shared by every settings section: pending reads show
// their loading copy, failures show the error with a retry that invalidates
// the section's query, and successes render what `render` builds.
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { failureMessage } from "../../../webview/failureMessage";

/** One settings section's chrome, wrapping what a loaded section renders. */
export const SectionBoundary = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly result: AsyncResult.AsyncResult<unknown, { readonly message: string }>;
    readonly loading: string;
    readonly retry: M;
    readonly render: () => C;
  },
) =>
  AsyncResult.match(options.result, {
    onInitial: () => h.div.class("section-loading").children(options.loading),
    onSuccess: () => h.div.children(options.render()),
    onFailure: (failure) =>
      h.div
        .class("section-error")
        .children(
          h.i.class("codicon codicon-error"),
          h.span.children(failureMessage(failure)),
          h.button.class("button").on("click", options.retry).children("Retry"),
        ),
  });

/** A settings section's heading. */
export const SectionHeader = <M>(h: Html.H<M>, options: { readonly title: string }) =>
  h.div.class("section-header").children(h.h2.children(options.title));

/** The section error banner. */
export const SectionError = <M>(
  h: Html.H<M>,
  options: { readonly pw: string; readonly message: string },
) =>
  h.div
    .class("section-error")
    .attr("data-pw", options.pw)
    .children(h.i.class("codicon codicon-error"), h.span.children(options.message));

/**
 * One labeled field: the label is bound to the input by `for`/`id`, and the
 * input keeps the name the submitted form reads and the e2e hook it fills.
 */
export const Field = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly id: string;
    readonly name: string;
    readonly pw?: string | undefined;
    readonly value: string;
    readonly onInput: (value: string) => M;
  },
) =>
  h.div.class("field").children(
    h.label.attr("for", options.id).children(options.label),
    h.input
      .class("setting-input")
      .attrs({ type: "text", name: options.name })
      .attr("id", options.id)
      .attr("data-pw", options.pw)
      .value(options.value)
      .on("input", ({ value }) => options.onInput(value)),
  );

/** A password field, which reads as text of no account. */
export const PasswordField = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly id: string;
    readonly name: string;
    readonly pw: string;
    readonly value: string;
    readonly onInput: (value: string) => M;
  },
) =>
  h.div.class("field").children(
    h.label.attr("for", options.id).children(options.label),
    h.input
      .class("setting-input")
      .attrs({ type: "password", name: options.name })
      .attr("id", options.id)
      .attr("data-pw", options.pw)
      .value(options.value)
      .on("input", ({ value }) => options.onInput(value)),
  );
