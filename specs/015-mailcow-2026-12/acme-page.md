# UI 015: the ACME page (System › Configuration › Services › ACME)

Notes of the part of feature 015 that builds the page mailcow 2026-12 added. The tasks of the
feature are in `tasks.md` of this directory, which another branch creates. API side:
`mailcow-rest-v2` feature 015, contract module `api/modules/service-settings/`, pinned at
`46648890f34e8a7e82912d698c3c5b498dbd2320` for this work (to be pinned again at integration).

Classic sources (mailcow tag `2026-12a`, paths under `data/web/`):
`templates/admin/tab-services-acme.twig`, `templates/admin.twig` 31-36 ("Services"),
`js/site/admin.js` 990-1658, `lang/lang.en-gb.json` (`acme.*`, 93 keys; `admin.services`;
`success.service_*`, `warning.service_settings_not_applied`, `danger.service_*`),
`inc/lib/mailcow/ServiceSettings/` (types, authorities, DNS providers, outcomes).

## Where the code is

| Part | File |
|---|---|
| Route `/system/services/acme` (`system-settings-service-acme`), lazy | `src/features/system-settings/routes.ts` |
| Page | `src/features/system-settings/pages/services/AcmePage.vue` |
| Certificate table and cards | `src/features/system-settings/components/services/AcmeCertificates.vue` |
| Rules only ACME has | `src/features/system-settings/services/acme-model.ts` |
| Generic field for the nine setting types | `src/features/system-settings/services/ServiceSettingField.vue` |
| Generic drafts, changes, checks, refusals | `src/features/system-settings/services/settings-model.ts` |
| Generic form (save, reset, `412`, `422`, secrets) | `src/features/system-settings/services/useServiceSettingsForm.ts` |
| API calls and query keys | `src/features/system-settings/api/service-settings.ts`, `src/api/query/keys.ts` |
| Navigation entry and its feature flag | `src/app/navigation/sections.ts` |
| Mock operations, data and scenarios | `tests/mocks/handlers/settings-services.ts`, `tests/mocks/factories/service-settings.ts`, `tests/mocks/scenarios/system-settings.ts` (`service-settings-*`) |

## Navigation and gating

- The sidebar group "System configuration" gets the section **Services** (`admin.services`)
  between Options and Routing, as the classic tab bar has it, with the one page **ACME**
  (`acme.title`). A section with one page shows no tab row, as everywhere in the app.
- Administrators only (route `roles: ['admin']` of the `/system` parent; the entry has
  `roles: ADMIN`).
- mailcow 2026-11: the entry needs `features.serviceSettings: true` of the identity, like the
  features of mailcow 2026-11 (UI 014), so the navigation asks the API nothing. The first version
  read `GET /capabilities/settings` from the sidebar. On a phone the navigation is created when
  it is opened, so that request went out then and, with an ended session, signed the user out
  before the navigation could be used (the session stories caught it in CI). The API now reports
  the fact in the identity as well. The page itself still reads the settings capabilities, as the
  other System settings pages do.
- A direct link on an installation without the capability shows "Page not found" in place with a
  link back, as the License page does when verification is disabled. No service operation is
  called. A `409` without a problem type from any of the page's operations does the same and
  invalidates the cached capabilities.
- `404` from the settings read (the acme container never published its settings) shows the
  classic `danger.service_unknown` ("The acme container has not reported its settings").

## Legacy form map

One page, one form, one save, in the classic order. Legacy tooltips (`*_info`) are help texts
under the field. Keys are of the section `acme` unless another section is named.

| Element | Legacy key(s) | Source of the value |
|---|---|---|
| Page title, intro | `title`, `info` | |
| Unreachable notice | `unreachable` | `settings.reachable === false` |
| Settings error | `settings_error` followed by the container's text | `status.settingsError` |
| `SKIP_LETS_ENCRYPT` notice (HTML) | `skip_info` | `status.acme.skipLetsEncrypt` |
| Section Certificates | `certificates` | |
| Table: columns | `col_certificate`, `col_names`, `col_type`, `col_expires`, `col_issuer` | `status.acme.certificates` |
| Table: days left | `expired`, `expires_today`, `expires_in` (%d days) | earliest `notAfter` of the folder |
| Table: times (classic tooltip) | `valid_until`, `renew_from` | `notAfter`, `renewAt` |
| Table: other authority | `other_ca` | certificate `acmeServerUrl` ≠ status `acmeServerUrl` |
| Table: empty, search, no match | `no_certificates`, `datatables.search`, `datatables.zeroRecords` | |
| Refresh, Check now | `admin.refresh`, `run_now` | |
| Job line | `running`; `last_run` + result (`result_ok` 0, `result_unvalidated` 3, `result_skip` 4, `result_error` other); `next_run`, `no_automatic_run` | job `acme` of the status |
| Logs link | `debug.logs` | route `operations-log`, `acme` |
| Section Certificate authority | `ca` | |
| Provider | `ca_choice`; options: authority names, `ca_custom` | `GET /acme-certificate-authorities` |
| Website link | `provider_website` | authority `websiteUrl` |
| Test warning | `ca_test_info` | authority `test`, or own service with Let's Encrypt's test directory |
| Directory URL | `directory_url`, `directory_url_info` | `DIRECTORY_URL` |
| EAB key ID | `eab_kid`, `eab_info` | `ACME_EAB_KID` |
| EAB HMAC key | `eab_hmac_key`, `eab_required`, `secret_set` | `ACME_EAB_HMAC_KEY` (write-only) |
| CA certificate | `ca_cert`, `ca_cert_info` (HTML), `ca_cert_in_use`, `valid_until` | `ACME_CA_CERT`, `status.acme.caCertificates` |
| Contact email | `account_email`, `account_email_info` | `ACME_ACCOUNT_EMAIL` |
| Section Validation | `challenge` | |
| Method | `challenge_choice`; `challenge_http`, `challenge_dns` with `challenge_http_info`, `challenge_dns_info` | `ACME_DNS_CHALLENGE` |
| Skip IP check, Skip HTTP check | `skip_ip_check(_info)`, `skip_http_verification(_info)` | `SKIP_IP_CHECK`, `SKIP_HTTP_VERIFICATION` |
| DNS provider | `dns_provider`, `dns_provider_choose`, `dns_provider_info` (HTML), `dns_docs` | `ACME_DNS_PROVIDER` (`choices`) |
| Access data | `dns_credentials` (group name); field names as published; `secret_set` | `ACME_DNS_CREDENTIALS` (`fieldSets`, `names`) |
| Access data state | `dns_credentials_ui`, `dns_credentials_file`, `dns_credentials_file_unused`, `dns_removed`, `dns_credentials_missing`, `dns_unlisted` (%s the DNS API) | `names`, `status.acme.dnsCredentials.file` |
| Section Names in the certificate | `names` | |
| Hostname | `hostname` | `status.acme.hostname` |
| Name settings | `only_mailcow_hostname`, `autodiscover_san`, `additional_san`, `enable_ssl_sni`, each with `_info` | settings of the same names |
| Section Key | `key` | |
| Key type | `key_type`, `key_type_info`, `key_type_tlsa` (%s the key type) | `ACME_KEY_TYPE`, `status.acme.keyType`, `status.acme.tlsa` |
| Summary of changes | `no_changes`, `change_one`, `changes` (%d), `changes_apply`, `changes_names`, `changes_ca`, `changes_key_type` | the change to send |
| Summary of the stored state | `overrides_ui`, `overrides_global`, `pending_list` with the field labels | `source`, `applied` of each setting |
| Buttons | `save`, `discard`, `reset_all`; confirmation `reset_confirm` | |

Messages:

| Outcome | Legacy key | Placeholder |
|---|---|---|
| Saved | `success.service_settings_saved` | |
| Saved, `meta.reloaded: false` | `warning.service_settings_not_applied`, then the success text | `acme` |
| Reset | `success.service_settings_reset` | |
| Check started | `success.service_job_started` | `acme` |
| `409 service-container-unreachable` | `danger.service_unreachable` (`problem.*` through `LEGACY_TEXTS`) | extension `service` |
| `422` on a setting, also a required one sent wrong | `danger.service_setting_invalid` | the setting, or the field of access data |
| `422 unknownField` | `danger.service_setting_unknown` | the setting |
| `422` access data: not a field of the provider | `danger.service_credential_unknown` | field, provider |
| `422` access data: `httpsUrl`, `credentialText` | `danger.service_credential_https`, `danger.service_credential_text` | field |
| Settings not published (`404`) | `danger.service_unknown` | `acme` |
| Required field empty | new-string `validation.required` (classic marks the field red without a text) | |
| `412` | the app's `sections.outdated.*`, `sections.saveAgain`, `sections.discard` | |

## Field dependency rules (from `admin.js`)

Names in capitals are settings. "Original" is the value as read.

**Authority (Provider).** The list is the offered authorities, the default one first and the
others by name, then "Own ACME service".

1. The original choice (`caOriginal`): the directory is Let's Encrypt's test directory when
   `LE_STAGING` is on, else `DIRECTORY_URL`. No directory → the default authority. A directory an
   offered authority has → that authority. Anything else → Own ACME service. So `LE_STAGING=y`
   shows as Own ACME service with the test directory in the Directory URL field.
2. Shown: Directory URL and CA certificate only for Own ACME service. EAB key ID and EAB HMAC key
   when the authority's binding is `optional` or `required` (Own ACME service: `optional`). The
   website link when the authority has one. The test warning when the authority issues test
   certificates, or when the Directory URL of an own service is Let's Encrypt's test directory.
3. Required: Directory URL for Own ACME service. EAB key ID, and the HMAC key unless one is set,
   when binding is `required`; then `eab_required` is shown under the HMAC key.
4. Stored (`values()`): `LE_STAGING` and `DIRECTORY_URL` follow the choice.
   - Choice unchanged: both keep their value. For Own ACME service the typed directory is stored;
     when `LE_STAGING` was on and the directory is no longer the test directory, `LE_STAGING`
     goes off as well.
   - Choice changed: `LE_STAGING` off; `DIRECTORY_URL` empty for the default authority, the
     authority's directory for another offered one, the typed one for an own service.
5. Nothing is cleared by a choice: a hidden field keeps what it holds, and a value typed into it
   before it was hidden is still sent.
6. Another authority is an edit before any value differs: Save is enabled and marks what is
   missing.

**Validation.** `ACME_DNS_CHALLENGE` is the choice HTTP (off) or DNS (on).

7. HTTP shows Skip IP check and Skip HTTP check; DNS shows the DNS provider, its access data and
   the state of the access data instead.
8. DNS requires a DNS provider. A provider from `mailcow.conf` that the list does not offer
   selects nothing; it is kept (nothing is sent) and `dns_unlisted` names it.
9. The access data fields are those of the selected provider, each a text, secret (hidden) or
   `https` URL input. Choosing another provider empties what was typed. Only a field with a typed
   value is sent, and what is sent replaces all stored names.
10. Stored names are shown as "set" only while the selected provider is the stored one.
11. `dns_removed` lists the stored names a save removes: those not typed again once any field is
    typed, and all of them when another provider is selected. In that case, with nothing typed,
    the save sends empty access data so that the old provider's data goes.
12. `dns_credentials_missing` when nothing is typed, nothing stays stored and
    `dns-01.conf` holds nothing.

**Names.**

13. "Only the hostname" disables "autodiscover and autoconfig" and "Additional names"; their
    values stay.
14. Additional names are comma-separated; the change is the list.

**Key.**

15. Without a value of `ACME_KEY_TYPE` the form shows the key type the status reports (RSA when
    there is no status); choosing that type is no change.
16. `key_type_tlsa` when TLSA records are published, the server presents the other key, and the
    record of the chosen key is not among them.

**Form.**

17. The summary counts the changes and says what they cause: names → `changes_names`,
    `LE_STAGING` or `DIRECTORY_URL` → `changes_ca`, `ACME_KEY_TYPE` → `changes_key_type`. Without
    changes it lists the stored state, or `no_changes`.
18. One second button: Discard while the form holds an edit; without an edit, and when an
    interface stored values, "Reset to mailcow.conf", which asks first and removes all of them.
19. Refresh reads the state again; the form is filled again only while it holds no edit.
20. Checks before sending (`invalid()`): `https` Directory URL, e-mail form, the characters of
    Additional names, EAB key ID and HMAC key patterns, a certificate and no key in the CA
    certificate, and for access data no whitespace, `'` or `\`, names and IDs in text fields,
    `https` in URL fields.

## The generic layer

`ServiceSettingField` renders a setting from `type` alone: `bool` a switch, `hosts` a line of
names, `url`, `email`, `text` single-line inputs, `pem` a multi-line input, `choice` a native
select of `choices` in the order given (label, else value), `secret` a password input,
`credentials` one input per field of the selected field set, or free `NAME=value` lines when the
service publishes no field sets. A page may show a choice of few values, or a `bool` with two
named states, as radio buttons. Under each field stand `Set in the UI`, `Set for all containers`
and `Not applied yet` from `source` and `applied`.

`useServiceSettingsForm(service)` holds the draft, builds the change (only what differs, in the
JSON form of each type; an empty selection of a choice and an untyped secret are not sent), runs
the checks, maps a `422` to fields and handles `412`. The ACME page adds only: the authority
choice (`prepare`, `effective`, `touched`), the required settings, labels, help texts, and the
order. A setting the page does not place is listed under "Advanced settings"
(`admin.advanced_settings`) with its name as the label, so a new ACME setting needs no code. A
second service needs a route, a navigation entry and a page that lists the fields; no field or
form code.

## Secrets (constitution V)

- `secret` and `credentials` are never read: the API returns `isSet` and, for access data, the
  stored names. The inputs start empty and say `set, enter a new value to replace it`
  (`acme.secret_set`) or "not set".
- A value is sent only when typed. The change is a direct client call through
  `useSecretRequest`; nothing typed enters a query or mutation cache, the address, storage or a
  log. The answer of the change (no secret in it) updates the cached settings.
- A save empties the fields; leaving the page drops the draft. A refused save (`412`, `422`, a
  failed request) keeps what was typed with the rest of the input.
- The mock API keeps secrets as "set" and access data as names only, and its request log shows
  `[redacted]` for `…HMAC_KEY` and `…CREDENTIALS` (`tests/mocks/redact.ts`).

## Decisions

1. **One form with one save**, always editable, instead of sections with their own edit and
   save: the API stores a change whole or not at all under one version tag, the container checks
   the certificates after every change, and the classic texts (`info`, `changes_apply`) describe
   one save and one reset "at the bottom".
2. **A native select for the DNS provider** (classic: a searchable drop-down of 194 providers).
   The app has no client-side searchable single select; the native control has type-ahead on a
   desktop and the system picker on a phone. Revisit if the owner misses the search.
3. **Help texts instead of tooltips**, and "valid until … renewal from …" as a second line of the
   Expires cell: tooltips are not reachable by touch.
4. **`secret_set` as the field's description**, not its placeholder, so that it stays visible
   while typing and is announced; "not set" is a new string.
5. **Per-field state** (`Set in the UI`, `Set for all containers`, `Not applied yet`) in addition
   to the classic summary line, which only shows while the form holds no change.
6. **The access data state as separate lines.** Classic joins the parts into one sentence by
   cutting and adding full stops; the app shows each legacy text whole.
7. **Checks apply to changed values only.** Classic checks some unchanged values too, and so
   blocks every save while `LE_STAGING=y` comes from `mailcow.conf` (its check reads the empty
   stored `DIRECTORY_URL`). The app checks the Directory URL that the field shows.
8. **An emptied Contact email is refused before sending** (`service_setting_invalid`): the type
   cannot be emptied, only reset; classic sends it and shows the same refusal after the reload.
9. **No removal of a single secret.** Classic has none either; "Reset to mailcow.conf" removes
   all stored values. The API would allow an empty secret.
10. **Typed secrets survive a refused save** (the relayhost form empties its password after every
    attempt): access data has up to eleven fields, and the `412` notice promises that the input
    is kept. They never leave component state.
11. **"Save again" after a `412` sends the same changes**, not the difference to the reloaded
    values: a setting changed elsewhere and not touched here stays as it was saved there.
12. **No automatic refresh** while a check runs; Refresh reads the state, as in the classic page.
13. **`GET /settings/services` is not called.** The navigation has the one fixed entry the classic
    interface has, and an unpublished service answers `404` on the settings read. The mock
    implements the operation.
14. **`statusError`** (the status command failed although the process manager answered) is shown
    as the container wrote it, above the then empty table; classic has no such state.
15. **Warning colours.** `text-amber-800` and the warning badge of the design system have a
    contrast of about 3.3:1 on white in the light theme (axe). The page uses `amber-900` and a
    neutral badge for "Not applied yet". The shared colours are not changed here.

## New strings (en, cs, sk)

| Key | en | cs | sk |
|---|---|---|---|
| `systemSettings.services.notSet` | not set | nenastaveno | nenastavené |
| `systemSettings.services.credentialLines` | One NAME=value per line. | Na každém řádku jedna položka NÁZEV=hodnota. | V každom riadku jedna položka NÁZOV=hodnota. |
| `systemSettings.acme.keyTypes.ecdsa`, `.rsa` | ECDSA, RSA | ECDSA, RSA | ECDSA, RSA |
| `systemSettings.acme.placeholders.directoryUrl` | https://acme.example.org/directory | same | same |
| `systemSettings.acme.placeholders.caCertificate` | -----BEGIN CERTIFICATE----- | same | same |
| `systemSettings.acme.placeholders.additionalNames` | smtp.example.org, imap.* | same | same |
| `enums.auditEventType.serviceSettingsUpdate` | Service settings changed | Nastavení služby změněno | Nastavenia služby zmenené |
| `enums.auditEventType.serviceJobRun` | Service jobs started | Úlohy služby spuštěny | Úlohy služby spustené |

The key types and placeholders are texts the classic template hard-codes. The Czech and Slovak
texts need the owner's review. The audit target `service` is named by the legacy `admin.service`
("Service").

## Contract notes

Nothing the classic page does is out of the contract's reach. Awkward spots, each with a proposal
in the hand-over report of this part:

1. `serviceSettings` was a member of the settings capabilities only, not of `identity.features`,
   where the features of mailcow 2026-11 are. Resolved: the identity reports it too (API commit
   43d97e8), and the sidebar reads it there.
2. `ServiceSettingsPatch` does not say under which path a bad entry of `hosts` or `credentials`
   is named. The page takes `values.<NAME>`, `values.<NAME>.<index>` and
   `values.<NAME>.<index>.name|value`; the mock uses the last form.
3. `choices` come "in the order the service lists them". The classic DNS provider list is ordered
   (ServerCow first, then by name) and leaves out APIs without fields. The page shows the order
   it gets.
4. The choices of `ACME_KEY_TYPE` have no label; the page names them "ECDSA" and "RSA" as the
   classic template does.

## Verification

Unit and component: `tests/unit/features/system-settings/services/` (models, the field for every
type, the page against the mock API: `422` with several entries, `409` on mailcow 2026-11,
unreachable service, stored and not applied, stale version tag, refused check, write-only
fields), `tests/unit/app/navigation/` (the gate). Browser: `tests/e2e/system-settings/services/acme.spec.ts`
on 360 px and desktop Chromium, also with the axe checks in both themes.

Only against a real mailcow 2026-12a: the exact violation paths of a `422`; the order and labels
of the 194 DNS providers; the status of a running check and the times after it; `applied` after
a reload that the container did not confirm; the audit records behind History; an authority file
added by the operator.
