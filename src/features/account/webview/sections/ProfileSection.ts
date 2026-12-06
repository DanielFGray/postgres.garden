import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Effect, Schema } from "effect";
import { errorMessage } from "@danielfgray/stompbox/http/client";
import { ApiCaller } from "../../../../httpapi-client";
import { Field, SectionBoundary, SectionHeader, SectionError } from "./boundary";
import { formatDate } from "../format";
import { User } from "../../../../../shared/schemas.js";
import { LoadProfile, type Profile } from "../queries";

/** The editable profile fields, as the form submits them. */
const profileFields = {
  username: Schema.String,
  name: Schema.NullOr(Schema.String),
  bio: Schema.NullOr(Schema.String),
  avatar_url: Schema.NullOr(Schema.String),
};

export const ProfileMessage = UiSchema.TaggedEnum({
  EditedUsername: { value: Schema.String },
  EditedName: { value: Schema.String },
  EditedBio: { value: Schema.String },
  EditedAvatarUrl: { value: Schema.String },
  Submitted: profileFields,
  Saved: { profile: User },
  Failed: { message: Schema.String },
  Retried: {},
});

/** Exported for the panel's layer wiring. */
export class SaveProfile extends Command.Service<SaveProfile>()("account/SaveProfile", {
  args: profileFields,
  success: ProfileMessage,
  // The saved user is the profile's new value, so a save needs no refetch,
  // and a failed save leaves the cache alone.
  writes: (message) => (message._tag === "Saved" ? [LoadProfile.set({}, message.profile)] : []),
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
            Effect.map((profile) => ProfileMessage.Saved({ profile })),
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

/**
 * The Model holds only what the visitor typed; a field with no edit shows the
 * loaded profile. A refetch therefore never overwrites an edit. A save writes
 * the saved user into the query and clears the edits in the same step, so
 * the fields go straight from the typed text to the server's.
 */
const Edits = Schema.Struct({
  username: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  bio: Schema.optional(Schema.String),
  avatar_url: Schema.optional(Schema.String),
});

export const ProfileSection = Html.component({
  name: "ProfileSection",
  model: Schema.Struct({ edits: Edits, saveError: Schema.NullOr(Schema.String) }),
  message: ProfileMessage,
  queries: { profile: { query: LoadProfile, args: () => ({}) } },
}).make({
  init: () => ({ edits: {}, saveError: null }),
  update: ($, message) =>
    ProfileMessage.match(message, {
      EditedUsername: ({ value }) => $.evolve({ edits: { ...$.model.edits, username: value } }),
      EditedName: ({ value }) => $.evolve({ edits: { ...$.model.edits, name: value } }),
      EditedBio: ({ value }) => $.evolve({ edits: { ...$.model.edits, bio: value } }),
      EditedAvatarUrl: ({ value }) => $.evolve({ edits: { ...$.model.edits, avatar_url: value } }),
      Submitted: ({ username, name, bio, avatar_url }) =>
        $.run(SaveProfile.make({ username, name, bio, avatar_url })),
      Saved: () => $.evolve({ edits: {}, saveError: null }),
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
          onSuccess: ({ value: profile }) => {
            const fields = shownFields(profile, model.edits);
            return [
              h.div.class("profile-section").children(
                SectionHeader(h, { title: "Profile" }),
                h.form
                  .class("profile-fields")
                  .on("submit", ProfileMessage.Submitted(fields))
                  .children(
                    Field(h, {
                      label: "Username",
                      id: "profile-username",
                      name: "username",
                      value: fields.username,
                      onInput: (value) => ProfileMessage.EditedUsername({ value }),
                    }),
                    Field(h, {
                      label: "Display Name",
                      id: "profile-name",
                      name: "name",
                      value: fields.name ?? "",
                      onInput: (value) => ProfileMessage.EditedName({ value }),
                    }),
                    h.div.class("field").children(
                      h.label.attr("for", "profile-bio").children("Bio"),
                      h.textarea
                        .class("setting-input setting-textarea")
                        .attrs({ maxlength: "2000", id: "profile-bio" })
                        .value(fields.bio ?? "")
                        .on("input", ({ value }) => ProfileMessage.EditedBio({ value })),
                      h.div
                        .class("field-hint")
                        .attr("style", "text-align: right")
                        .children(`${(fields.bio ?? "").length}/2000`),
                    ),
                    Field(h, {
                      label: "Avatar URL",
                      id: "profile-avatar",
                      name: "avatar_url",
                      value: fields.avatar_url ?? "",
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
                                  .children(
                                    h.i.class("codicon codicon-verified-filled"),
                                    " Verified",
                                  )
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
            ];
          },
        }),
    });
  },
});

/** Each field as the form shows it: the visitor's edit, else the loaded value. */
const shownFields = (profile: Profile, edits: typeof Edits.Type) => ({
  username: edits.username ?? profile.username,
  name: edits.name ?? profile.name,
  bio: edits.bio ?? profile.bio,
  avatar_url: edits.avatar_url ?? profile.avatar_url,
});
