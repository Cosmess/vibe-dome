// Tabelas do npm 12.2.0, tiradas do próprio código dele
// (lib/utils/cmd-list.js e @npmcli/config/lib/definitions). Geradas, não editadas à mão.
const split = (text) => new Set(text.trim().split(/\s+/));
export const NPM_BOOL = split(`
  all allow-same-version audit bin-links bypass-2fa color commit-hooks
  dangerously-allow-all-scripts description dev diff-ignore-all-space diff-name-only
  diff-no-prefix diff-text dry-run engine-strict expect-results force foreground-scripts
  format-package-lock fund git-tag-version global global-style if-present ignore-extension
  ignore-scripts include-staged include-workspace-root include-attestations init-private
  install-links json legacy-bundling legacy-peer-deps link long offline
  omit-lockfile-registry-resolved optional package-lock package-lock-only
  allow-unused-patches ignore-patch-failures ignore-existing keep-edit-dir parseable
  allow-scripts-pending allow-scripts-pin prefer-dedupe prefer-offline prefer-online
  production progress provenance read-only rebuild-bundle save save-bundle save-dev
  save-exact save-optional save-peer save-prod packages-all sign-git-commit sign-git-tag
  strict-peer-deps strict-allow-scripts strict-npmrc strict-ssl timing unicode
  update-notifier usage version versions workspaces workspaces-update yes
`);
export const NPM_VALUE = split(`
  _auth access allow-directory allow-file allow-git allow-remote allow-scripts also
  audit-level auth-type before browser ca cache cache-max cache-min cafile call cert cidr
  cpu depth diff diff-dst-prefix diff-src-prefix diff-unified editor expect-result-count
  expires extension-file fetch-retries fetch-retry-factor fetch-retry-maxtimeout
  fetch-retry-mintimeout fetch-timeout git globalconfig global-ignore-file heading
  https-proxy include init-author-email init-author-name init-author-url init-license
  init-module init-type init-version init.author.email init.author.name init.author.url
  init.license init.module init.version install-strategy key libc local-address location
  lockfile-version loglevel logs-dir logs-max name maxsockets message min-release-age
  min-release-age-exclude node-gyp node-options noproxy omit only orgs os otp package
  pack-destination packages patches-dir edit-dir prefix preid provenance-file proxy
  registry replace-registry-host save-prefix sbom-format sbom-type scope scopes
  packages-and-scopes-permission orgs-permission password token-description script-shell
  searchexclude searchlimit searchopts searchstaleness shell tag tag-version-prefix to
  umask user-agent userconfig viewer which workspace
`);
export const NPM_SHORT = {
    "enjoy-by": "before",
    desc: "description",
    help: "usage",
    local: "no-global",
    n: "no-yes",
    no: "no-yes",
    porcelain: "parseable",
    readonly: "read-only",
    reg: "registry",
    iwr: "include-workspace-root",
    ws: "workspaces",
    a: "all",
    c: "call",
    f: "force",
    g: "global",
    L: "location",
    l: "long",
    m: "message",
    p: "parseable",
    C: "prefix",
    S: "save",
    B: "save-bundle",
    D: "save-dev",
    E: "save-exact",
    O: "save-optional",
    P: "save-prod",
    "?": "usage",
    H: "usage",
    h: "usage",
    v: "version",
    w: "workspace",
    y: "yes",
};
export const NPM_COMMANDS = split(`
  access approve-scripts audit bugs cache ci completion config dedupe deny-scripts
  deprecate diff dist-tag docs doctor edit exec explain explore find-dupes fund get help
  help-search init install install-ci-test install-scripts install-test link ll login
  logout ls org outdated owner pack patch ping pkg prefix profile prune publish query
  rebuild repo restart root run sbom search set stage start stop team test token trust
  undeprecate uninstall unpublish update version view whoami
`);
export const NPM_ALIASES = {
    author: "owner",
    home: "docs",
    issues: "bugs",
    info: "view",
    show: "view",
    find: "search",
    add: "install",
    unlink: "uninstall",
    remove: "uninstall",
    rm: "uninstall",
    r: "uninstall",
    un: "uninstall",
    rb: "rebuild",
    list: "ls",
    ln: "link",
    create: "init",
    i: "install",
    it: "install-test",
    cit: "install-ci-test",
    u: "update",
    up: "update",
    c: "config",
    s: "search",
    se: "search",
    tst: "test",
    t: "test",
    ddp: "dedupe",
    v: "view",
    "run-script": "run",
    "clean-install": "ci",
    "clean-install-test": "install-ci-test",
    x: "exec",
    why: "explain",
    la: "ll",
    verison: "version",
    ic: "ci",
    innit: "init",
    in: "install",
    ins: "install",
    inst: "install",
    insta: "install",
    instal: "install",
    isnt: "install",
    isnta: "install",
    isntal: "install",
    isntall: "install",
    "install-clean": "ci",
    "isntall-clean": "ci",
    hlep: "help",
    "dist-tags": "dist-tag",
    upgrade: "update",
    udpate: "update",
    rum: "run",
    sit: "install-ci-test",
    urn: "run",
    ogr: "org",
};
//# sourceMappingURL=npm-tables.js.map