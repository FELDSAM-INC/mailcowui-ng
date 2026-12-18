# mailcow 2026-12 adaptation (interface)

Maintainer scope (decided 18 December 2026): one release supports both mailcow 2026-11 and
2026-12 / 2026-12a. Existing screens run on both; what 2026-12 added needs 2026-12. The API side
of this feature is `specs/015-mailcow-2026-12/tasks.md` in `mailcow-rest-v2`. No release is
published merely by completing this implementation.

Upstream: tag `2026-12a`. The classic screens this feature follows:

- DNS check: `data/web/inc/ajax/dns_diagnostics.php` (the page), `data/web/js/site/mailbox.js`
  (copying a value), `data/web/css/site/mailbox.css` (`#dnscheck`), `dnsInfoModal` in
  `data/web/templates/modals/mailbox.twig`, the `diagnostics.*` keys of `lang.en-gb.json`.
- Languages: `$AVAILABLE_LANGUAGES` in `data/web/inc/vars.inc.php`, `data/web/lang/lang.ar-sa.json`.
- Domain administrator dialog: `data/web/templates/modals/admin.twig`.

## Rules for this feature

- The contract is pinned at the API commit that describes the DNS check of 2026-12
  (`contract/VERSION.json`). That commit lists `group`, `state` and `tlsa` of a check and
  `stateSummary` of a result as optional; the final contract requires them and the API always
  sends them. The pin is a commit of its own and is redone against the final API commit when the
  two sides are integrated.
- mailcow's own texts are used through its language keys, loaded from the installation
  (`docs/conventions.md`, "Translations and forms"). A key that only 2026-12 has comes from the
  bundled `en-gb` snapshot on 2026-11.
- The API presents the DNS check of 2026-12 on every mailcow release it supports, so the page
  does not ask which release it runs on.

## Implementation checklist

- [x] Contract pinned at the API commit with the DNS check of 2026-12; client types generated.
- [x] Bundled `en-gb` snapshot (and the mock's Czech and Slovak files) refreshed from `2026-12a`
  with `npm run i18n:snapshot`; `diagnostics.optional`, which 2026-12 removed, supplies
  `diagnostics.state_optional` where a file has only the old key (`legacy-key-aliases.ts`).
- [x] DNS check page as the classic page of 2026-12: the groups Server, Mail delivery and Client
  setup; the state of each record and the count line; the active TLSA record with its key type,
  the record for switching, "DANE fails"; "In DNS" lines; the zone file download under mailcow's
  label; mocks that always send the new members, validated against the pinned contract.
- [x] Language `ar-sa` in the app's locales and in the default language menu.
- [x] Domain administrator form: the domain list is searchable. The form already used the shared
  domain picker, which the API searches; a test now pins it. No code changed.
- [x] Services → ACME page (administrators only, offered on mailcow 2026-12): the form map, the
  field rules, the decisions and the validation are in [acme-page.md](acme-page.md).

## Legacy form map: DNS check

| Element | Classic (2026-12) | Text |
|---|---|---|
| Heading, notice, documentation | `dnsInfoModal` | `diagnostics.dns_records`, `diagnostics.dns_records_24hours`, `diagnostics.dns_records_docs` |
| Group headings | `.dns-group` | `diagnostics.group_server`, `diagnostics.group_delivery`, `diagnostics.group_clients` |
| State of a record | `.dns-state` | `diagnostics.state_ok`, `diagnostics.state_missing`, `diagnostics.state_different`, `diagnostics.state_optional` |
| State of a check that could not be made | none | new `dns.diagnostics.states.notVerified` |
| Count line | `.dns-summary`: "label: count" per state with a record | the state texts above |
| TLSA tags | `.dns-tag` with the key type in brackets | `diagnostics.tlsa_active`, `diagnostics.tlsa_standby` |
| TLSA explanations | `.dns-hint` | `diagnostics.tlsa_active_info`, `diagnostics.tlsa_standby_info`, `diagnostics.tlsa_dane_fails` |
| Values in DNS | `.dns-current`: "In DNS:" per value | `diagnostics.current` |
| Value derived from address records | `.dns-hint` | `diagnostics.cname_from_a` |
| Zone file download | `#download-zonefile` | `diagnostics.download_zonefile` |
| After copying | `mailcow_alert_box` | `admin.copy_to_clipboard` |
| Table headers on wide screens | the table of 2026-11 | `diagnostics.dns_records_name`, `_type`, `_data`, `_status` |
| Search, no match | none | `datatables.search`, `datatables.zeroRecords` |

New string: `dns.diagnostics.states.notVerified` ("Not verified", "Neověřeno", "Neoverené"; the
Czech and Slovak words are those of the summary line it replaces). Strings of the app that
mailcow's texts replace, and that are removed: the status labels (`dns.diagnostics.status.*`), the
two scope headings, the four summary groups, "Values found", "No record found", the heading of
the server facts and "Download".

## Decisions

Decided from the classic page and `docs/conventions.md`; none needed the owner.

1. **Layout.** The app's design stays: cards below 768 px, a table from there, as every list of
   the app. The table keeps the four classic column headers, whose keys mailcow still ships. A
   card has what an item of the classic list has, in its order: the state (next to the heading,
   with the state's colour on the card's edge), the value with its copy button, the explanation
   of a TLSA key, the DANE note, the values in DNS, the reason and the notes.
2. **Groups.** In the order the API lists them, under mailcow's names, each with an icon as on
   the classic page (a server, an envelope, a screen). A group is shown when it has a record, so
   the server group is the administrators'. A group of a later API release keeps the name the API
   gives it.
3. **One search** for all groups, where each of the two lists had its own. A group without a
   match is not shown.
4. **States.** The API's `state` is shown, never derived in the app. A state of a later release
   is shown as "Not verified". The marker "This record is optional." is gone: a missing optional
   record has the state Optional, and an optional record that is published is OK or Different, as
   on the classic page. This replaces the status labels and summary groups of UI 010 (FR-059,
   FR-060, FR-062). The reason still says why a check was not verified.
5. **Count line.** The API's `stateSummary`, in the classic order, a state without a record left
   out, written "label: count" as the classic page writes it. It counts every check, whatever the
   attention filter shows. "All required records are correct" and the filter stay.
6. **"In DNS" lines** follow the classic page: none for a correct record with an exact expected
   value, none for the standby TLSA record, none when nothing was found (the state says so). The
   active TLSA record lists the published records only when it is missing among them.
7. **TLSA.** The tag is mailcow's text followed by the key type in brackets, as the classic page
   composes it; `rsa` and `ecdsa` are written in capitals as there, another type as the API gives
   it (contract). "DANE fails" is shown when the API's `daneFails` says so.
8. **Derived values.** The note of `matchedByAddressRecords` is shown whenever the API sends it.
   The classic page shows its hint only next to a value that differs.
9. **Zone file.** The download keeps its place in the zone file section, next to copying and
   viewing the file, which the classic page lacks, and not in the count line.
10. **Copy buttons.** The app's shared copy button, named after what it copies ("Copy expected
    value of …"), for the record name as well. Its caption is the app's own everywhere, so
    `diagnostics.copy` is not used; the message after copying is mailcow's in both interfaces.
11. **Facts of the run** (host name, addresses, time) moved into the summary and lost their own
    heading "Server", which would have stood next to the group of that name.
12. **Texts on both releases.** On 2026-11 the new keys come from the snapshot, in English. At
    2026-12a only `en-gb` and `de-de` have them, so every other language shows them in English,
    as its classic interface does, until its file has them. The alias gives the optional state
    the old sentence in a file that has only `diagnostics.optional`: every file of 2026-11, and
    the other languages of 2026-12, where the classic interface says "Optional" in English.
13. **Types.** `DnsCheck` and `DnsDiagnosticsResult` of `@/api` require the four new members
    already; `runDiagnostics` casts the generated type once. Nothing has to change when the final
    contract is pinned; the two type aliases can then go.
14. **Arabic.** Numbers keep the digits 0 to 9 (`ar-SA-u-nu-latn`): the classic interface shows
    them in every language, and a number field could not read back Arabic-Indic digits it had
    shown. No right-to-left layout, as upstream has none.

## Validation (not a release handoff)

Run in the worktree on 18 December 2026; the browser stories on the production build.

- Tests were written before the code. Seen failing first: the language file tests for the alias
  and the snapshot fallback, and the Arabic tests (a number field showed `٦٫٥`). The component
  tests of the page were written first and run once their components existed. The domain search
  test passed at once: the form already had the search.
- `npx vitest run` on `tests/unit/features/dns` (with `installation-texts.spec.ts`, which gives
  the page the language files of 2026-11), `tests/unit/mocks`, `tests/unit/i18n`,
  `tests/unit/scripts`, `tests/unit/api`, `tests/unit/app`, the two domain specs that name the
  mailbox size label, and `tests/unit/features/administrators/domain-search.spec.ts`: passed.
- `npm run lint`, `format:check`, `typecheck`, `i18n:check`, `contract:check`: passed.
- Browser, `SKIP_A11Y=1` as in CI, mobile and desktop Chromium: the DNS check stories
  (`diagnostics-result`, `diagnostics-run`), the other DNS stories that open the page
  (`keyboard-only`, `reflow`, `storage-and-secrets`, `entry-points-check-dns`, `permissions`),
  the language stories (`preferences`, `i18n`) and the domain picker story of the administrator
  form: passed.
- Accessibility scan of the page, run by hand in both themes: the only findings are the contrast
  of the shared badge's error and warning tones in the light theme, which the page had before
  with the same badges. The new texts pass; the count "Not verified" got a darker tone for it.
- Not run: the whole unit suite and WebKit (CI runs both), the smoke test against a real API (its
  expectations are updated), Lighthouse and the bundle budget.
- Not verified against a real installation: the page with the API's implementation of the new
  members, and the texts on a mailcow 2026-11 host.
