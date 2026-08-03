"use strict";

const prisma = require("../config/prisma");

// Per-tenant (site) authentication policy. The site owner controls how members
// sign up and log in from the backoffice; members never choose these. Defaults
// keep the existing phone+password flow working with OTP off until an admin
// turns it on.

const SIGNUP_OTP_MODES = ["REQUIRED", "DISABLED"];
const PHONE_LOGIN_MODES = ["PASSWORD", "OTP", "PASSWORD_OR_OTP"];
const OTP_PROVIDERS = ["local_mock"]; // real providers (twilio, ...) added later
const OTP_ENVIRONMENTS = ["test", "live"];

// Fields an admin may set + how to coerce/validate them.
const FIELD_VALIDATORS = {
  phoneSignupEnabled: (v) => Boolean(v),
  signupOtpMode: (v) => oneOf(String(v).toUpperCase(), SIGNUP_OTP_MODES, "DISABLED"),
  phoneLoginMode: (v) => oneOf(String(v).toUpperCase(), PHONE_LOGIN_MODES, "PASSWORD"),
  otpProvider: (v) => oneOf(String(v).toLowerCase(), OTP_PROVIDERS, "local_mock"),
  otpEnvironment: (v) => oneOf(String(v).toLowerCase(), OTP_ENVIRONMENTS, "test"),
  googleEnabled: (v) => Boolean(v),
  lineEnabled: (v) => Boolean(v),
  telegramEnabled: (v) => Boolean(v),
  profileCompletionRequired: (v) => Boolean(v),
};

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

// Shape returned to callers (safe: no secrets in this model at all).
function serialize(row) {
  return {
    phoneSignupEnabled: row.phoneSignupEnabled,
    signupOtpMode: row.signupOtpMode,
    phoneLoginMode: row.phoneLoginMode,
    otpProvider: row.otpProvider,
    otpEnvironment: row.otpEnvironment,
    googleEnabled: row.googleEnabled,
    lineEnabled: row.lineEnabled,
    telegramEnabled: row.telegramEnabled,
    profileCompletionRequired: row.profileCompletionRequired,
    updatedAt: row.updatedAt,
  };
}

// Read the policy for a site, creating the default row on first access so the
// admin UI always has something to edit.
async function getPolicy(siteId) {
  let row = await prisma.tenantAuthPolicy.findUnique({ where: { siteId } });
  if (!row) {
    row = await prisma.tenantAuthPolicy.create({ data: { siteId } });
  }
  return serialize(row);
}

// Update the policy for a site. Only known fields are applied and each is
// validated/coerced to a safe value.
async function setPolicy(siteId, patch = {}) {
  await getPolicy(siteId); // ensure a row exists
  const data = {};
  for (const [field, validator] of Object.entries(FIELD_VALIDATORS)) {
    if (patch[field] !== undefined) data[field] = validator(patch[field]);
  }
  const row = await prisma.tenantAuthPolicy.update({ where: { siteId }, data });
  return serialize(row);
}

// Public-safe config for the member frontend. Reports which sign-up / login
// methods are available so the UI can render the right options. No secrets.
async function getPublicConfig(siteId) {
  const p = await getPolicy(siteId);

  // A social provider is member-facing only when BOTH the policy flag is on AND
  // the provider config is ACTIVE (tested + credentials set). We resolve that
  // here and expose the minimal non-secret bits the frontend needs (e.g. the
  // Telegram bot username for the Login Widget). Loaded lazily to avoid a hard
  // dependency cycle.
  // eslint-disable-next-line global-require
  const authProvider = require("./authProvider.service");
  let telegram = false;
  let telegramBotUsername = null;
  if (p.telegramEnabled) {
    try {
      const cfg = await authProvider.getConfig(siteId, "telegram");
      if (cfg.status === "ACTIVE") {
        telegram = true;
        telegramBotUsername = (cfg.publicConfig && cfg.publicConfig.botUsername) || null;
      }
    } catch (_e) {
      /* provider not configured yet */
    }
  }

  // LINE is member-facing only when the policy flag is on AND the provider
  // config is ACTIVE (channel credentials set + tested). We expose the public
  // channelId so the frontend can render the login button; the Channel Secret
  // stays server-side and is never returned.
  let line = false;
  let lineChannelId = null;
  if (p.lineEnabled) {
    try {
      const cfg = await authProvider.getConfig(siteId, "line");
      if (cfg.status === "ACTIVE") {
        line = true;
        lineChannelId = (cfg.publicConfig && cfg.publicConfig.channelId) || null;
      }
    } catch (_e) {
      /* provider not configured yet */
    }
  }

  // Google Sign-In: expose the public Client ID so the member portal can load
  // Google Identity Services and render the button. Only surfaced when the
  // provider is enabled + ACTIVE + has a clientId configured.
  let google = false;
  let googleClientId = null;
  if (p.googleEnabled) {
    try {
      const cfg = await authProvider.getConfig(siteId, "google");
      if (cfg.status === "ACTIVE") {
        googleClientId = (cfg.publicConfig && cfg.publicConfig.clientId) || null;
        google = Boolean(googleClientId);
      }
    } catch (_e) {
      /* provider not configured yet */
    }
  }

  return {
    phoneSignup: {
      enabled: p.phoneSignupEnabled,
      otpMode: p.signupOtpMode, // REQUIRED | DISABLED
    },
    phoneLogin: {
      mode: p.phoneLoginMode, // PASSWORD | OTP | PASSWORD_OR_OTP
    },
    providers: {
      google,
      line,
      telegram,
    },
    telegram: telegram ? { botUsername: telegramBotUsername } : null,
    lineConfig: line ? { channelId: lineChannelId } : null,
    googleConfig: google ? { clientId: googleClientId } : null,
  };
}

module.exports = {
  getPolicy,
  setPolicy,
  getPublicConfig,
  SIGNUP_OTP_MODES,
  PHONE_LOGIN_MODES,
  OTP_PROVIDERS,
  OTP_ENVIRONMENTS,
};
