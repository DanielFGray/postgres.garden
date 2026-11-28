import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema } from "effect";
import { errorMessage } from "@danielfgray/stompbox/http/client";
import { ApiCaller } from "../../../../httpapi-client";
import { Field, SectionBoundary, SectionHeader, SectionError } from "./boundary";
import { formatDate } from "../format";
import { LoadProfile, type Profile } from "../queries";

export const ProfileMessage = UiSchema.TaggedEnum({
  Seeded: {
    username: Schema.String,
    name: Schema.NullOr(Schema.String),
    bio: Schema.NullOr(Schema.String),
    avatar_url: Schema.NullOr(Schema.String),
  },
  DraftsKept: {},
  EditedUsername: { value: Schema.String },
  EditedName: { value: Schema.String },
  EditedBio: { value: Schema.String },
  EditedAvatarUrl: { value: Schema.String },
  Submitted: {},
  Saved: { username: Schema.String },
  Failed: { message: Schema.String },
  Retried: {},
});

/** Exported for the panel's layer wiring. */
export class SaveProfile extends Command.Service<SaveProfile>()("account/SaveProfile", {
  args: {
    username: Schema.String,
    name: Schema.NullOr(Schema.String),
    bio: Schema.NullOr(Schema.String),
    avatar_url: Schema.NullOr(Schema.String),
  },
  success: ProfileMessage,
  invalidates: () => [LoadProfile],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ username, name, bio, avatar_url }) =>
        api
          .call("account.profile.save", (client) =>
            client.users.patchMe({
              payload: {
                username,
                name: name ?? undefined,
                bio: bio ?? undefined,
                avatar_url: avatar_url ?? undefined,
              },
            }),
          )
          .pipe(
            Effect.map((user) => ProfileMessage.Saved({ username: user.username })),
            Effect.catch((error) =>
              Effect.succeed(ProfileMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Retrying a failed load invalidates the section's query. */
/** Exported for the panel's layer wiring. */
export class ReloadProfile extends Command.Service<ReloadProfile>()("account/ReloadProfile", {
  invalidates: () => [LoadProfile],
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

export const ProfileSection = Html.component({
  name: "ProfileSection",
  model: Schema.Struct({
    username: Schema.String,
    name: Schema.NullOr(Schema.String),
    bio: Schema.NullOr(Schema.String),
    avatar_url: Schema.NullOr(Schema.String),
    saveError: Schema.NullOr(Schema.String),
  }),
  message: ProfileMessage,
  queries: {
    profile: {
      query: LoadProfile,
      args: () => ({}),
      // Every successful read seeds the drafts, so a save's refetch lands the
      // server's truth in the fields the way the Solid refresh did. A read
      // that failed keeps what the visitor typed.
      onChange: (result) =>
        AsyncResult.match(result, {
          onInitial: () => ProfileMessage.Seeded(emptyDrafts()),
          onSuccess: ({ value }: { value: Profile }) =>
            ProfileMessage.Seeded({
              username: value.username,
              name: value.name,
              bio: value.bio,
              avatar_url: value.avatar_url,
            }),
          onFailure: () => ProfileMessage.DraftsKept(),
        }),
    },
  },
}).make({
  init: () => emptyDrafts(),
  update: ($, message) =>
    ProfileMessage.match(message, {
      Seeded: ({ username, name, bio, avatar_url }) =>
        $.evolve({ username, name, bio, avatar_url }),
      DraftsKept: () => $,
      EditedUsername: ({ value }) => $.evolve({ username: value }),
      EditedName: ({ value }) => $.evolve({ name: value }),
      EditedBio: ({ value }) => $.evolve({ bio: value }),
      EditedAvatarUrl: ({ value }) => $.evolve({ avatar_url: value }),
      Submitted: () =>
        $.run(
          SaveProfile.make({
            username: $.model.username,
            name: $.model.name,
            bio: $.model.bio,
            avatar_url: $.model.avatar_url,
          }),
        ),
      Saved: () => $.evolve({ saveError: null }),
      Failed: ({ message }) => $.evolve({ saveError: message }),
      Retried: () => $.run(ReloadProfile.make()),
    }),
  view: (h, model) => {
    const busy = h.isRunning(SaveProfile);
    return SectionBoundary(h, {
      result: h.queries.profile,
      loading: "Loading profile...",
      retry: ProfileMessage.Retried(),
      render: () =>
        AsyncResult.match(h.queries.profile, {
          onInitial: () => [],
          onFailure: () => [],
          onSuccess: ({ value: profile }) => [
            h.div.class("profile-section").children(
              SectionHeader(h, { title: "Profile" }),
              h.form
                .class("profile-fields")
                .on("submit", ProfileMessage.Submitted())
                .children(
                  Field(h, {
                    label: "Username",
                    id: "profile-username",
                    name: "username",
                    value: model.username,
                    onInput: (value) => ProfileMessage.EditedUsername({ value }),
                  }),
                  Field(h, {
                    label: "Display Name",
                    id: "profile-name",
                    name: "name",
                    value: model.name ?? "",
                    onInput: (value) => ProfileMessage.EditedName({ value }),
                  }),
                  h.div.class("field").children(
                    h.label.attr("for", "profile-bio").children("Bio"),
                    h.textarea
                      .class("setting-input setting-textarea")
                      .attrs({ maxlength: "2000", id: "profile-bio" })
                      .value(model.bio ?? "")
                      .on("input", ({ value }) => ProfileMessage.EditedBio({ value })),
                    h.div
                      .class("field-hint")
                      .attr("style", "text-align: right")
                      .children(`${(model.bio ?? "").length}/2000`),
                  ),
                  Field(h, {
                    label: "Avatar URL",
                    id: "profile-avatar",
                    name: "avatar_url",
                    value: model.avatar_url ?? "",
                    onInput: (value) => ProfileMessage.EditedAvatarUrl({ value }),
                  }),
                  h.div
                    .class("field")
                    .children(
                      h.label.children("Role"),
                      h.div
                        .class("field-value")
                        .children(
                          h.span.class(`badge badge-${profile.role}`).children(profile.role),
                        ),
                    ),
                  h.div
                    .class("field")
                    .children(
                      h.label.children("Verified"),
                      h.div
                        .class("field-value")
                        .children(
                          profile.is_verified
                            ? h.span
                                .class("badge badge-verified")
                                .children(h.i.class("codicon codicon-verified-filled"), " Verified")
                            : h.span.class("badge badge-unverified").children("Unverified"),
                        ),
                    ),
                  h.div
                    .class("field")
                    .children(
                      h.label.children("Member Since"),
                      h.div.class("field-value").children(formatDate(profile.created_at)),
                    ),
                  ...(model.saveError === null
                    ? []
                    : [SectionError(h, { pw: "profile-save-error", message: model.saveError })]),
                  h.div.attr("style", "margin-top: 12px").children(
                    h.button
                      .class("button button-primary")
                      .attrs({ type: "submit", disabled: busy ? "" : undefined })
                      .children(busy ? "Saving..." : "Save Changes"),
                  ),
                ),
            ),
          ],
        }),
    });
  },
});

const emptyDrafts = () => ({
  username: "",
  name: null,
  bio: null,
  avatar_url: null,
  saveError: null,
});
