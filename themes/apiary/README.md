# APIARY Keycloak theme

This directory is the deployment boundary for the presentation-only Keycloak
theme mounted by APIARY's `keycloak` stack.

The look is the dashboard's ("Verbatim"): paper and ink, thin rules, straight
corners, the mark in the bar, two typefaces. Nothing of it is chosen here:
`css/tokens.css` (the colour roles, light, dark and more contrast), the mark,
the favicon and the fonts are taken over from `Xore-Inc/apiary-dashboard` and
pinned by content hash in `theme.lock`.

- `login/` inherits Keycloak's supported `keycloak.v2` templates and adds
  only local presentation resources: `tokens.css`, `fonts.css`, and
  `login.css`, which applies the roles to what the parent renders.
  `xore-auth.js` is progressive enhancement (the mode switch, the two steps
  of the one-page form, the busy state of a passkey button).
- `account/` inherits `keycloak.v3` (a compiled application): the same roles
  and fonts, `account.css`, the mark as its logo, and `xore-account.js`.
- `email/` replaces the one bare upstream shell (`html/template.ftl`) with a
  table layout in the same colours as literal values.

Files below `resources/` are named after their content
(`login-1a2b3c4d.css`), because browsers keep them for 30 days under their
address; `.github/scripts/theme-names.py --write` renames after an edit. The
names above are given without the hash. Install the directory as a whole.

Prefer inherited templates. No authenticator, credential, session,
authorization, or recovery logic belongs here.
