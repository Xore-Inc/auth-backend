/* APIARY Keycloak login theme -- Xore interaction layer (#103).
 *
 * Progressive enhancement only: every behavior here is additive on top of
 * Keycloak's own login.ftl/webauthn*.ftl markup and scripts. If this file
 * fails to load or throws, the plain inherited Keycloak form (username +
 * password on one page, real submit button) still works exactly as
 * Keycloak ships it -- #104's own acceptance criterion. Nothing here
 * replaces Keycloak's request handling, WebAuthn ceremony, or validation;
 * it only stages the existing fields visually and adds a mode switch,
 * mirroring the historical production login's interaction (auth-backend
 * commit 3c2779a) without reviving its bespoke WebAuthn fetch endpoints --
 * this reads/writes only Keycloak's own real field IDs.
 *
 * Loaded via theme.properties' `scripts=js/xore-auth.js`, which Keycloak
 * injects as a plain blocking <script> in <head> (base/login/template.ftl)
 * -- not type="module" -- so the pre-paint block below runs synchronously
 * before first paint, same as the historical page's own inline bootstrap.
 * Everything DOM-dependent waits for DOMContentLoaded since <body> does
 * not exist yet when this executes.
 */
(function () {
  "use strict";

  // The reader's own choice of light or dark. Until one is made the page
  // follows the system, as the dashboard does. (The key is new on purpose:
  // the earlier layer wrote "dark" under "hp-theme" on every first visit,
  // so a value found there was never a choice.)
  var MODE_KEY = "apiary-mode";
  var DARK_CLASS = "pf-v5-theme-dark";
  var systemDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function storedMode() {
    try {
      var t = localStorage.getItem(MODE_KEY);
      return t === "light" || t === "dark" ? t : null;
    } catch (e) {
      return null;
    }
  }

  function modeInForce() {
    return storedMode() || (systemDark && systemDark.matches ? "dark" : "light");
  }

  // A chosen mode is written where the stylesheet reads it (the roles follow
  // color-scheme) and where PatternFly reads it (its own dark class, which
  // the parent template otherwise sets from the system alone).
  function show(mode) {
    var root = document.documentElement;
    root.dataset.theme = mode;
    root.classList.toggle(DARK_CLASS, mode === "dark");
  }

  // ---- Before the first paint (runs immediately, before body exists) ----
  if (storedMode()) show(storedMode());

  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  ready(function () {
    // The parent template sets the dark class from the system once the head
    // has loaded and again whenever the system changes; a choice outlasts both.
    if (storedMode()) show(storedMode());
    if (systemDark && systemDark.addEventListener) {
      systemDark.addEventListener("change", function () {
        if (storedMode()) show(storedMode());
        else labelToggle();
      });
    }
    setupThemeToggle();
    setupStagedLogin();
    setupPasskeyBusyState();
    labelAttemptedUsername();
  });

  // ---- The name shown on a later step (template.ftl's own username macro)
  // is a read-only field under a label that points at "username", an id
  // that step does not have: a screen reader meets a field without a name
  // (axe: label, critical). The label is pointed at the field it stands
  // over. Upstream markup this repository does not own, mended after
  // render, as xore-account.js does for the account console's buttons. ----
  function labelAttemptedUsername() {
    var field = document.getElementById("kc-attempted-username");
    if (!field || document.getElementById("username")) return;
    var label = document.querySelector('label[for="username"]');
    if (label) label.htmlFor = field.id;
  }

  // ---- The mode switch, at the end of the bar (placed by login.css) ----
  function labelToggle() {
    var btn = document.getElementById("theme-toggle");
    if (!btn) return;
    var mode = modeInForce();
    var other = mode === "dark" ? "light" : "dark";
    btn.textContent = mode === "dark" ? "Dark" : "Light";
    btn.setAttribute("aria-label", "Colour mode: " + mode + ". Switch to " + other + ".");
    btn.setAttribute("title", "Switch to " + other);
  }

  function setupThemeToggle() {
    if (document.getElementById("theme-toggle")) return; // don't double-inject
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "theme-toggle";
    btn.className = "theme-toggle";
    // In the bar when the page has one, so it is reached first by keyboard
    // and scrolls with the page; on the body otherwise.
    (document.getElementById("kc-header") || document.body).appendChild(btn);
    labelToggle();

    btn.addEventListener("click", function () {
      var next = modeInForce() === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(MODE_KEY, next);
      } catch (e) {}
      show(next);
      labelToggle();
    });
  }

  // ---- Identity-then-credential staging on top of login.ftl's combined
  // username+password form -- Keycloak's default browser flow renders both
  // fields on one page/one submit; this only changes what's visible and
  // when, never what gets submitted or how. Real field IDs (#username,
  // #password) and the form's own onsubmit="login.disabled = true" are
  // Keycloak's, confirmed against the pinned release (keycloak.lock). ----
  function setupStagedLogin() {
    var form = document.getElementById("kc-form-login");
    if (!form) return; // not the combined login page -- nothing to stage
    var userInput = document.getElementById("username");
    var passInput = document.getElementById("password");
    if (!userInput || !passInput) return; // identity-only or password-only step

    var userGroup = userInput.closest(".pf-v5-c-form__group");
    var passGroup = passInput.closest(".pf-v5-c-form__group");
    var submitBtn = form.querySelector('input[type="submit"], button[type="submit"]');
    if (!userGroup || !passGroup || !submitBtn) return;

    // A failed attempt re-renders this same page with an error already
    // attached -- show both fields immediately so the error is visible in
    // context instead of hiding it behind a "Continue" step the user
    // already passed. Checked against the whole form, not just the
    // password group: confirmed live that Keycloak's real login.ftl
    // attaches the shared "Invalid username or password" error to
    // #username (messagesPerField.getFirstError('username','password'),
    // via the username field's own macro call), not #password -- an
    // invalid-credentials retry would otherwise get staged straight back
    // to the identity step, one extra click removed from where the visible
    // error actually is.
    if (form.querySelector('[aria-invalid="true"]')) return;

    var whoLabel = document.createElement("div");
    whoLabel.className = "kc-signing-in-as";
    whoLabel.hidden = true;
    var whoText = document.createElement("span");
    whoText.className = "kc-signing-in-as__who";
    var changeBtn = document.createElement("button");
    changeBtn.type = "button";
    changeBtn.className = "kc-change-username";
    changeBtn.textContent = "change";
    whoLabel.appendChild(document.createTextNode("signing in as "));
    whoLabel.appendChild(whoText);
    whoLabel.appendChild(changeBtn);
    passGroup.parentNode.insertBefore(whoLabel, passGroup);

    var isValueProp = "value" in submitBtn;
    var originalLabel = isValueProp ? submitBtn.value : submitBtn.textContent;
    function setLabel(text) {
      if (isValueProp) submitBtn.value = text;
      else submitBtn.textContent = text;
    }

    function showIdentityStep() {
      passGroup.hidden = true;
      whoLabel.hidden = true;
      userGroup.hidden = false;
      setLabel("Continue");
      submitBtn.dataset.step = "identity";
      userInput.focus();
    }
    function showCredentialStep() {
      whoText.textContent = userInput.value.trim();
      userGroup.hidden = true;
      whoLabel.hidden = false;
      passGroup.hidden = false;
      setLabel(originalLabel);
      submitBtn.dataset.step = "credential";
      passInput.focus();
    }

    changeBtn.addEventListener("click", showIdentityStep);

    form.addEventListener("submit", function (e) {
      if (submitBtn.dataset.step === "identity") {
        e.preventDefault();
        if (!userInput.value.trim()) {
          userInput.focus();
          return;
        }
        // The form's own inline onsubmit="login.disabled = true" (Keycloak's
        // anti-double-submit guard) already ran by this point -- it fires on
        // every submit event regardless of preventDefault() here, since
        // preventDefault only cancels the default navigation, not sibling
        // handlers. Left alone, the button stays permanently disabled once
        // the credential step appears: it was never a real submission, so
        // nothing else re-enables it. Caught live: the Sign In button did
        // nothing after entering a password, on every attempt.
        submitBtn.disabled = false;
        showCredentialStep();
      }
      // Credential-step submit: Keycloak's own inline onsubmit handler
      // (login.disabled = true) already runs via the form's own attribute,
      // and is the real submission this time -- left disabled until the
      // page navigates away.
    });

    userInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && submitBtn.dataset.step === "identity") {
        e.preventDefault();
        if (userInput.value.trim()) showCredentialStep();
      }
    });

    showIdentityStep();
  }

  // ---- Passkey ceremony busy state -- Keycloak's own webauthnAuthenticate.js
  // /webauthnRegister.js own the actual navigator.credentials call and
  // already attach a { once: true } click listener to these exact IDs
  // (confirmed against the pinned release), so this only adds a visual
  // busy state alongside it -- never replaces or races Keycloak's own
  // handler. ----
  function setupPasskeyBusyState() {
    ["authenticateWebAuthnButton", "registerWebAuthn"].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener("click", function () {
        btn.setAttribute("aria-busy", "true");
        btn.classList.add("kc-busy");
      });
    });
  }
})();
