// Pure view helpers shared by the auth panel's views. Named in CapitalCase
// like components, and typed by the caller's message so any component can use
// them. Every `data-pw` hook the Playwright e2e suite relies on is set here or
// by the views.
import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";

/** The heading block every auth view opens with. */
export const Header = <M>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly subtitle: string;
  },
) =>
  h.div
    .class("auth-header")
    .children(h.h2.children(options.title), h.p.class("auth-subtitle").children(options.subtitle));

/** The error banner. Solid's markup wrapped the text in a `span` beside a codicon. */
export const ErrorBanner = <M>(
  h: Html.H<M>,
  options: {
    readonly pw: string;
    readonly message: string;
  },
) =>
  h.div
    .class("auth-error")
    .attr("data-pw", options.pw)
    .children(h.i.class("codicon codicon-error"), h.span.children(options.message));

/** A link-styled navigation button. */
export const LinkButton = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly onClick: M;
    readonly pw?: string | undefined;
  },
) =>
  h.button
    .class("auth-link")
    .attr("data-pw", options.pw)
    .on("click", options.onClick)
    .children(options.label);

/** The `or` divider between the form and the GitHub button. */
export const Divider = <M>(h: Html.H<M>) =>
  h.div.class("auth-divider").children(h.span.children("or"));

/**
 * One labeled field: the label is bound to the input by `for`/`id`, which the
 * old markup left out and the role-based test locators require.
 */
export const Field = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly id: string;
    /** The e2e hook on the input, as the Solid version carried it. */
    readonly pw?: string | undefined;
    readonly input: View.ElementBuilder<M, never, any, any>;
  },
) =>
  h.div
    .class("auth-field")
    .children(
      h.label.attr("for", options.id).children(options.label),
      options.input.attr("id", options.id).attr("data-pw", options.pw),
    );

/** The primary submit button, disabled and relabelled while a run is in flight. */
export const SubmitButton = <M>(
  h: Html.H<M>,
  options: {
    readonly pw: string;
    readonly label: string;
    readonly busyLabel: string;
    readonly busy: boolean;
  },
) =>
  h.button
    .class("button auth-button-primary")
    .attrs({ type: "submit", "data-pw": options.pw, disabled: options.busy ? "" : undefined })
    .children(options.busy ? options.busyLabel : options.label);

/** The GitHub button, the last block of every form view. */
export const GitHubButton = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly onClick: M;
  },
) =>
  h.button
    .class("button auth-button-github")
    .attrs({ type: "button" })
    .on("click", options.onClick)
    .children(h.i.class("codicon codicon-github"), options.label);
