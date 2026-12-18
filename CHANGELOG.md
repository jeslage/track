# Changelog

## [0.7.0](https://github.com/jeslage/track/compare/v0.6.0...v0.7.0) (2026-12-18)


### Features

* **dashboard:** icon-only switch button beside stop in the sidebar timer ([d819c2d](https://github.com/jeslage/track/commit/d819c2d9ac8c90fe036d37319042a0ec0ab907f7))
* **dashboard:** summary view on the time entries page ([baf2b95](https://github.com/jeslage/track/commit/baf2b9576ebdac04ba8a47d708f7311a79ee984e))

## [0.6.0](https://github.com/jeslage/track/compare/v0.5.0...v0.6.0) (2026-12-16)


### Features

* **dashboard:** pinned projects with a dashboard widget ([bf26096](https://github.com/jeslage/track/commit/bf26096d6f1aba006922762d1fcb92e01f975fec))

## [0.5.0](https://github.com/jeslage/track/compare/v0.4.1...v0.5.0) (2026-12-15)


### Features

* **dashboard:** add timer card to the dashboard home page ([b5acaf0](https://github.com/jeslage/track/commit/b5acaf05a27c10e4a885930a0a4451bffff8c9c1))
* **dashboard:** customizable home page with draggable widgets ([ee1ab29](https://github.com/jeslage/track/commit/ee1ab2963777ca094d3c5deb3a2f3635f3ed3813))

## [0.4.1](https://github.com/jeslage/track/compare/v0.4.0...v0.4.1) (2026-12-08)


### Bug Fixes

* **dashboard:** let sidebar timer buttons wrap so German labels fit ([62e0495](https://github.com/jeslage/track/commit/62e049567d4ea69ec61e06b75d6c7646a2236908))

## [0.4.0](https://github.com/jeslage/track/compare/v0.3.0...v0.4.0) (2026-12-08)


### Features

* **dashboard:** add a per-person language preference ([fc55116](https://github.com/jeslage/track/commit/fc551168a28b98d1bfc0c9cdef7ac8ca52b3c485))
* **dashboard:** format dates and numbers in the chosen language ([33668e3](https://github.com/jeslage/track/commit/33668e3de545679ca0f2c4bff470e2dbcdd4f8eb))
* **dashboard:** show client dots and project keys in selects ([82ed810](https://github.com/jeslage/track/commit/82ed8104b16e7343279667bb3f56f14a5ac7e481))
* **dashboard:** translate action messages and form validation ([b69e2b9](https://github.com/jeslage/track/commit/b69e2b969969052a6ed2b41e4cd02655491f682e))
* **dashboard:** translate duration units ([0e39861](https://github.com/jeslage/track/commit/0e398610fce650a5755cd295a69b144e5d2f292d))
* **dashboard:** translate the interface into German ([83eec86](https://github.com/jeslage/track/commit/83eec86213dc3d3a4c00637872d475e965a77557))
* translate core rule errors in the dashboard ([a5f95db](https://github.com/jeslage/track/commit/a5f95dbb19a4ea07d8e30dc20b2d01448ecb6a05))


### Bug Fixes

* **auth:** list a person's devices without the freshness check ([de3f926](https://github.com/jeslage/track/commit/de3f926092b095f7121c9f0c8e264bb65649efec))
* **core:** fixed unit symbols for durations ([8dc8f56](https://github.com/jeslage/track/commit/8dc8f565851658c4a58ddc948739c69730b6ea26))
* **dashboard:** add an icon to the Preferences settings tab ([6817398](https://github.com/jeslage/track/commit/6817398c9a37be31045ffd52c022a8819659b49c))
* **dashboard:** translate the period labels on project and client pages ([c55b071](https://github.com/jeslage/track/commit/c55b0719acd7e8bb5b7b56ff14ede9eae7a6e978))

## [0.3.0](https://github.com/jeslage/track/compare/v0.2.0...v0.3.0) (2026-12-08)


### Features

* **dashboard:** filter the project list by client ([7d21b0c](https://github.com/jeslage/track/commit/7d21b0c241056bf58448c453c6c56404a395c855))
* **dashboard:** restyle the entries timeline ([f2eb02e](https://github.com/jeslage/track/commit/f2eb02e817cb9197cf728f27ad566c7a34616155))
* **menubar:** ask what to do with idle time ([192afbc](https://github.com/jeslage/track/commit/192afbc5c68f9c2043ee590915b840cf9cee2314))
* **menubar:** glass panel, new header layout and English/German UI ([0e9443a](https://github.com/jeslage/track/commit/0e9443ac437fd21259139858618a4c369d256529))
* **menubar:** notify when a timer is forgotten ([e62f272](https://github.com/jeslage/track/commit/e62f272bcca6b3080cb2ae94894e980d3cd6d4cd))
* **menubar:** open the popover from anywhere with ⌘⇧Space ([bc5bbe2](https://github.com/jeslage/track/commit/bc5bbe24a5666a79b95693348d00e71cd77c4844))
* **menubar:** search projects, key chips and ⌘1–⌘0 in the project list ([3fe2425](https://github.com/jeslage/track/commit/3fe24253ef010701d59c5d99bcc08681a68fc723))
* **menubar:** settings window with launch at login ([a19fc73](https://github.com/jeslage/track/commit/a19fc7391dcbb715e01b7b009ccd2d777acd245b))


### Bug Fixes

* **dashboard:** cap the entries timeline width and loosen the row spacing ([7eeec28](https://github.com/jeslage/track/commit/7eeec28572d049186773ebf6916d4a225b81fbef))
* **menubar:** drop the window shadow on glass so it has no dark rim ([f357547](https://github.com/jeslage/track/commit/f3575478c257edd9ff5d820943f05b3f6504bc5a))

## [0.2.0](https://github.com/jeslage/track/compare/v0.1.0...v0.2.0) (2026-12-07)


### ⚠ BREAKING CHANGES

* the sync protocol no longer carries `tags`; update CLIs together with the server.

### Features

* add client colors to core and cli ([0189350](https://github.com/jeslage/track/commit/0189350482829ec97fd7799ee0441aaede761d5d))
* allow the same project name under different clients ([518d9b4](https://github.com/jeslage/track/commit/518d9b4251a07e5544616c697e9912b345bd2428))
* allow umlauts and other letters in client short codes ([265d311](https://github.com/jeslage/track/commit/265d3119d8b514a8128da9aae6926ad8af209bc2))
* assign people to clients; creating projects needs leading the client ([93a6217](https://github.com/jeslage/track/commit/93a6217a6fdf50b6bb5fcb5862335b67ad88441b))
* **auth:** @track/auth, the owner's account and the CLI's device login ([9c5267e](https://github.com/jeslage/track/commit/9c5267e88eaa46fdb77eac3030294dbf55b743bc))
* **auth:** organization, roles and invite-only sign-up ([8546ef3](https://github.com/jeslage/track/commit/8546ef3bf0774365eb5a5e5eddf305f6d4ea5ece))
* billable flag, hourly rates and currency, plus date/time/month pickers ([ba2d12b](https://github.com/jeslage/track/commit/ba2d12b5086c750b8512996253b4ee15fcef6d1d))
* blue app icon and favicon background ([#1447](https://github.com/jeslage/track/issues/1447)e6) ([1133642](https://github.com/jeslage/track/commit/1133642ed824625ffd7f08d169578439d3d4929b))
* change the password only through a mailed link, settings in cards ([a5f730d](https://github.com/jeslage/track/commit/a5f730d9357bfbd4a67fd47a71fe36d2547001d0))
* **cli,menubar:** status --json names the server; menu bar opens that dashboard ([ff0cf4f](https://github.com/jeslage/track/commit/ff0cf4ffe3d00227f9851f4457aa5954f1a1b872))
* **cli:** add add, rm, switch and forgotten-timer guard ([7587044](https://github.com/jeslage/track/commit/7587044f9ad34e72823aaac933092b9f91236a67))
* **cli:** days and times follow a zone; track config timezone ([ce0f444](https://github.com/jeslage/track/commit/ce0f44484e1f534651ae9155cab6a265de93fbb7))
* client codes are 2-3 characters, keys line up in the dashboard ([05c2226](https://github.com/jeslage/track/commit/05c222647d135a82ee33297df13e4bf687cd702e))
* **cli:** follow the server's role, and stay with one account ([dedab09](https://github.com/jeslage/track/commit/dedab099740e192d0ee49a162c39790cca1c477b))
* **cli:** log in through the browser, and notice when a login is revoked ([cb7fd95](https://github.com/jeslage/track/commit/cb7fd9598729949f459fddc90fd397b2849e1fc1))
* **cli:** login, logout, whoami, sync and background auto-sync ([0495308](https://github.com/jeslage/track/commit/04953085e8b78044cfaba1dd409722604b976ef9))
* **cli:** machine-readable --json for status, project list, start, switch, stop ([91f297d](https://github.com/jeslage/track/commit/91f297db0b1f1ae92cf8dc0ab9e9257bc7864b4b))
* **cli:** named profiles for separate databases and server logins ([3bd1cd3](https://github.com/jeslage/track/commit/3bd1cd3990fd2b28b4b9d31a544a3d41425bc808))
* **cli:** online mode, so timers sync between dashboard, CLI and menu bar ([f3d4a29](https://github.com/jeslage/track/commit/f3d4a299bf7dbdc64b8969dea98e12c538ba3395))
* **cli:** show project keys and ask for client codes ([0137f37](https://github.com/jeslage/track/commit/0137f37f319d8adfc3bf4b760351f8303d71fc4d))
* **core:** actor and permissions on every mutation ([db557e4](https://github.com/jeslage/track/commit/db557e4ea156b7bec8cf82ba4a8e28fdd8238031))
* **core:** add project keys and required client codes ([ef273d4](https://github.com/jeslage/track/commit/ef273d4b4a6038907eff822f3444f1dd366e2c00))
* **core:** discard timers shorter than TRACK_MIN_SECONDS on stop ([1a73a90](https://github.com/jeslage/track/commit/1a73a902c9e0ae45be05c28593214246f51839e9))
* **core:** scope reads and writes to the acting account ([1395290](https://github.com/jeslage/track/commit/13952907daece20703397fc4effee226cf8d0d12))
* **core:** setAssignments, one atomic change of a person's client and project assignments ([a9c26a0](https://github.com/jeslage/track/commit/a9c26a024eaef409717216f2a533bcb385cfe114))
* **core:** sync roles in the store ([2e97d3a](https://github.com/jeslage/track/commit/2e97d3a818f57b3c7d95738ec082ec61effce0bd))
* **core:** the client side of sync ([4f8917f](https://github.com/jeslage/track/commit/4f8917f90d0f3c8b0fb740798e2f939a18774131))
* **core:** the sync server's persistence ([9801346](https://github.com/jeslage/track/commit/98013466b5b06ca2f358bf8bb02cb05ccfb657c3))
* **core:** zone helpers (day keys, zoned instants, DST-safe) ([77c2ae8](https://github.com/jeslage/track/commit/77c2ae814365ce555c3973bbe08d8ef4a20be61c))
* **dashboard:** a bare device page with an OTP input ([5c4d0fd](https://github.com/jeslage/track/commit/5c4d0fdb8f7e5116459d0b8efd3a5418952a03f4))
* **dashboard:** a member page to assign a person to clients and projects in one go ([34de4aa](https://github.com/jeslage/track/commit/34de4aa90621d7d264ef0e5aed1f80815a1240de))
* **dashboard:** a settings area with Account and Devices ([4866925](https://github.com/jeslage/track/commit/4866925ab8adb352c713ebc52d19540eb4517551))
* **dashboard:** add client/project pages, reports, theming and new UI style ([8f47f1b](https://github.com/jeslage/track/commit/8f47f1b90618277be81dbca9e60f2a348af42234))
* **dashboard:** add Next.js dashboard ([d284c52](https://github.com/jeslage/track/commit/d284c5249f33c8d7774287f22351a4b1aa9fa340))
* **dashboard:** alerts and toasts when the password link is sent ([b328df1](https://github.com/jeslage/track/commit/b328df1eff3d7d22a62332056a089eec12308cf3))
* **dashboard:** avatar menu in the sidebar with account, devices and sign out ([e6d4930](https://github.com/jeslage/track/commit/e6d4930850f508f6cfe84852c326a688f1dd0f5c))
* **dashboard:** change your display name ([61b065d](https://github.com/jeslage/track/commit/61b065d7b230ba78e7039356ad84f581f2ec1ef2))
* **dashboard:** change your password while signed in ([c9fec1f](https://github.com/jeslage/track/commit/c9fec1f62680638e6d74500b538bcce41e577eaf))
* **dashboard:** color themes with per-theme favicons ([ce96900](https://github.com/jeslage/track/commit/ce96900844aed653ad189747a45014fb07051879))
* **dashboard:** command menu with keyboard shortcuts ([5e037ac](https://github.com/jeslage/track/commit/5e037ac26bf492d28e59e16c7e05e1598221419f))
* **dashboard:** configurable sidebar title and page titles via TRACK_SIDEBAR_TITLE ([765909f](https://github.com/jeslage/track/commit/765909f13a63041845d4c04ec7fde76e03cb641a))
* **dashboard:** data tables with sorting, entries page, project budgets, hour heatmap and stat strip ([fa0e2c0](https://github.com/jeslage/track/commit/fa0e2c0b8bd43e294ce72bd1e42c2e6ebcfa8e3e))
* **dashboard:** days, reports and forms follow the viewer's and the organization's zone ([4226277](https://github.com/jeslage/track/commit/4226277afb8570fcaf04082da5265ff7c2937b15))
* **dashboard:** edit, delete and add entries ([0ee2a6e](https://github.com/jeslage/track/commit/0ee2a6e91e008ff15df65a9b6f1005ffc824614e))
* **dashboard:** every read and action is scoped to the signed-in member ([2f09253](https://github.com/jeslage/track/commit/2f09253d0d635776e8228bd490623f08c48433f9))
* **dashboard:** favicon and sidebar logo from the app icon ([a46eb8a](https://github.com/jeslage/track/commit/a46eb8a8730c99e4962866bed0d1a0463c2e8a8d))
* **dashboard:** live updates over SSE via PRAGMA data_version ([eb158ee](https://github.com/jeslage/track/commit/eb158ee89ca31efed0747860473908771b7cac8e))
* **dashboard:** log out all other devices ([57a246d](https://github.com/jeslage/track/commit/57a246d4332ba0d1e30ce4016e291d258ab99948))
* **dashboard:** manage clients and projects ([c247659](https://github.com/jeslage/track/commit/c247659849a532e459cfa7f1ce1c2e12d229b030))
* **dashboard:** members, invitations and project teams ([d0aac6a](https://github.com/jeslage/track/commit/d0aac6aca63cb488baff01517ee839c37bb4d266))
* **dashboard:** more color themes, theme picker in the settings menu ([18751c4](https://github.com/jeslage/track/commit/18751c4091fa462e200c4e7017ba5ed963d9da45))
* **dashboard:** order timers table columns by what then when ([42e69ce](https://github.com/jeslage/track/commit/42e69ce464004ee0257eeeabd60774a60779a707))
* **dashboard:** preferences with the display zone and the organization zone ([b86f04c](https://github.com/jeslage/track/commit/b86f04c7fd8cfd4fd0025fd7e80f1176af4368c6))
* **dashboard:** route tabs on client and project pages, report view, table and sidebar polish ([743ad51](https://github.com/jeslage/track/commit/743ad516e7a43244a9208df0a6d41ae804316401))
* **dashboard:** separate day and time fields in the entry editor ([4087b09](https://github.com/jeslage/track/commit/4087b09a67bbec13dcb5478ee42c1390c9abcca5))
* **dashboard:** serve the sync API when TRACK_SERVER_TOKEN is set ([55815d5](https://github.com/jeslage/track/commit/55815d588bdb74cbddb9b1d05b68d76db3d09563))
* **dashboard:** show a stop button for the running project ([1163345](https://github.com/jeslage/track/commit/116334591b165d950be7066bf7ca5a9746e56c05))
* **dashboard:** show the running version in the sidebar footer ([b583c3b](https://github.com/jeslage/track/commit/b583c3b491f6356bcecaf7a26e5b9ccad5e7e4e8))
* **dashboard:** show time entries as a day-grouped timeline ([94d87d6](https://github.com/jeslage/track/commit/94d87d66b47cbc49df82093f7736d78cb36c498d))
* **dashboard:** sign in, devices, and nothing without a session ([8f1ec3f](https://github.com/jeslage/track/commit/8f1ec3f1a6367cc2921c324f1b329ae96f308d2c))
* **dashboard:** start a timer from the projects table and project page ([895437a](https://github.com/jeslage/track/commit/895437aa036d4219d384a3861a08c81acb0ebb5a))
* **dashboard:** start, switch and stop timers ([5945de9](https://github.com/jeslage/track/commit/5945de972ea182c626679fba0ca3ef44c6f00b60))
* **dashboard:** the project's team is a tab ([d6e4cee](https://github.com/jeslage/track/commit/d6e4ceed24736ceb521935fc9e000176e3061406))
* **db:** account tables for login (migration 0004) ([0a97685](https://github.com/jeslage/track/commit/0a976858f6efdc247834900272cc254c7d1c23a0))
* **db:** add project number and backfill client codes ([88046da](https://github.com/jeslage/track/commit/88046daefd905e7f48055ab1056b66c5d6688f30))
* **db:** organization, member, invitation and project_members tables ([057607b](https://github.com/jeslage/track/commit/057607b8a7a15e466df789ecfb9795e3beee17c3))
* **db:** schema groundwork for team sync (migration 0003) ([85f40d5](https://github.com/jeslage/track/commit/85f40d583fd969a9c59737dbd1dc5d7eeb8ba7cd))
* delete a project together with its entries ([0625c89](https://github.com/jeslage/track/commit/0625c892d1ddfbcf16c58d623d3ec2ea0f4ef3d8))
* email (invitations and password reset) ([08e9f5e](https://github.com/jeslage/track/commit/08e9f5e77967f5701a54328860efe95cec5e7aef))
* hash session tokens at rest and resolve the client address behind trusted proxies ([a477959](https://github.com/jeslage/track/commit/a477959c141a6e43608a50943a908d8f0a054720))
* install the CLI from the release with curl, track update, and CLI binaries built in the release workflow ([b54a32c](https://github.com/jeslage/track/commit/b54a32c6c54b3c0ed30ac5ca4fa94671f6105ec4))
* invitations are mailed ([e4a8284](https://github.com/jeslage/track/commit/e4a828494558eece2b8e50a88179f74b14000e05))
* mail a notice when a password is changed ([cfd0c3a](https://github.com/jeslage/track/commit/cfd0c3a2f593328065b075d6e5af23a0eb85d398))
* **mail:** add the logo ring before the wordmark in the mail layout ([3d82efe](https://github.com/jeslage/track/commit/3d82efe81b12900e804ec2bb7c0ad51f70baab85))
* **mail:** SMTP transport and react-email templates ([684e24e](https://github.com/jeslage/track/commit/684e24e0365635d97bb1824ef4886df5d567d955))
* **menubar:** app icon, install to /Applications, set the bundle bit ([53ecd06](https://github.com/jeslage/track/commit/53ecd06a60a9249af0480a148da6826192fc55b3))
* **menubar:** follow the CLI's profile; test: keep CLI tests off the real login ([de9a663](https://github.com/jeslage/track/commit/de9a663f8d26f8ef000dcd8394eb405c58a36f56))
* **menubar:** native macOS menu bar app for the running timer ([cd4b540](https://github.com/jeslage/track/commit/cd4b540a098528e841f3ee8ca151a1b97817ec3d))
* **menubar:** show sync state and a revoked login ([669f642](https://github.com/jeslage/track/commit/669f642687338593d3eaba00af7bb9de5833ed17))
* notes on clients and projects, larger hero and toolbar buttons ([2136405](https://github.com/jeslage/track/commit/2136405b6e225ace10a10bc62952ed48acc18964))
* online mode for the CLI ([1c86d6e](https://github.com/jeslage/track/commit/1c86d6e7b6e910e582cf268ed657a033db094f5e))
* organization and personal time zone columns, org:update permission ([9f947d5](https://github.com/jeslage/track/commit/9f947d504dc60461d2b92964f1290bdb1b12750f))
* password reset by mail ([86799e3](https://github.com/jeslage/track/commit/86799e3f84d92b3aea14c2743311ef3687202fdc))
* planned time in working days, table toolbar, drop hour heatmap ([22523aa](https://github.com/jeslage/track/commit/22523aaf3d722635334b73bb049c7691434d5702))
* project team as a tab ([91bdb80](https://github.com/jeslage/track/commit/91bdb806b9f0262589a17dddf2be8feba77fe840))
* replace tags with free key/value properties on clients and projects ([9756e8d](https://github.com/jeslage/track/commit/9756e8d32d5cee987134f3b829d1dbe8b026409a))
* self-hosting with accounts in Docker, docs, LICENSE, CONTRIBUTING, SECURITY ([9eee107](https://github.com/jeslage/track/commit/9eee1074b3536294db1f74d1be643e8a3f491a0c))
* **server:** accounts mode and a pluggable authenticator ([13c3438](https://github.com/jeslage/track/commit/13c343832624be885a813f6ec4d2b2ab40898f6c))
* **server:** backup command and Dokploy scheduled-job recipe ([c1260f3](https://github.com/jeslage/track/commit/c1260f31fba644c9ce29a5d9ef09ca61da741bdc))
* **server:** reset-password command for servers without mail ([177ada5](https://github.com/jeslage/track/commit/177ada5ba631291ac50a8138de26e934117bc85f))
* **server:** the sync API as a Request -&gt; Response handler ([04e9c18](https://github.com/jeslage/track/commit/04e9c18173d46e8fb849f116b266bc61211748d8))
* settings (account, password, devices) ([d630e8c](https://github.com/jeslage/track/commit/d630e8ce02ea40529e6c7cc5968345c2fde1385b))
* **sync:** @track/sync, the pure protocol and rules for team sync ([26461b2](https://github.com/jeslage/track/commit/26461b2eda775777cc48764fe2bb7207a7c1d8aa))
* **sync:** catalog protocol and matching, transport interface with an HTTP client ([a0b81c0](https://github.com/jeslage/track/commit/a0b81c0b7aa26d0858847697e001bb5784f8536b))
* **sync:** scope pull, push and catalog to the member ([adccf05](https://github.com/jeslage/track/commit/adccf05ffbad69b77f789c14dd6b1c5347b092b1))
* teams on one server (phase 3) ([62e1b19](https://github.com/jeslage/track/commit/62e1b198e0b08d8bae444f63d96067e01f936d1b))
* validate entry writes in core and add dashboard action plumbing ([9291c70](https://github.com/jeslage/track/commit/9291c70aed4cdd2c21239f07f8f158b70b207d03))


### Bug Fixes

* a good reset link no longer shows 'This link doesn't work' ([4cfe018](https://github.com/jeslage/track/commit/4cfe018231325d481dc467147de76447be46f865))
* **auth:** problems found in an independent security review ([4320d09](https://github.com/jeslage/track/commit/4320d094e155e9f5b5d609de87a48c3937f5193b))
* **core:** every write stamps a strictly later updated_at ([eeb80d2](https://github.com/jeslage/track/commit/eeb80d25f1943cde0a86be618593809f8b666044))
* **core:** throw when linkPath leaves no link behind ([28cccbc](https://github.com/jeslage/track/commit/28cccbc9d292d38d1edabdb122a2a0e7821b94b5))
* **dashboard:** align client badge and show project count on clients table ([ff7a98b](https://github.com/jeslage/track/commit/ff7a98b031eb4afdc1b8044fd33e047e6a6747c8))
* **dashboard:** align the name form's save button with the input ([6ae1dab](https://github.com/jeslage/track/commit/6ae1dab11ea97b09fba5cdf594749555dc92af12))
* **db:** client-less project numbers are unique only once numbered ([86bb708](https://github.com/jeslage/track/commit/86bb7088d1afb467ff6bc187ae0c35d6f1834adf))
* **docker:** lock the shared bun cache mount between parallel installs ([82ecb93](https://github.com/jeslage/track/commit/82ecb93572ebc7dc656628bb136003a2de8c1c5a))
* **docker:** pass TRACK_SIDEBAR_TITLE through to the container ([b681c07](https://github.com/jeslage/track/commit/b681c0708bef9ab8f04e95b2f1fb11aa872fd318))
* end the live-update stream when its login ends ([45dd0af](https://github.com/jeslage/track/commit/45dd0af05f08fd86200125d67f900fe5e73a5897))
* findings from the independent review of phase 3 ([15a6f4b](https://github.com/jeslage/track/commit/15a6f4bf105d12f901efecf71b4b27a1db410a62))
* findings from the independent review of the mail features ([82b9a45](https://github.com/jeslage/track/commit/82b9a45d72045eed6f938d16fd42764c51efe07f))
* findings from the review of settings, and the notice mail's date ([932f46a](https://github.com/jeslage/track/commit/932f46a0155f5c25ee3013e386cefe16fc81607e))
* hide project budgets from sync pulls of those who can't see them, keep people's time on a catalog move ([e570425](https://github.com/jeslage/track/commit/e5704250566b960461deb45e77756c06e9b35da0))
* lead rules for projects, and people keep access when a client is deleted or projects merge ([9ad98d1](https://github.com/jeslage/track/commit/9ad98d1c488e15ab171da69fe89fa8b3dd900ff2))
* **menubar:** build with only the Command Line Tools ([272c044](https://github.com/jeslage/track/commit/272c044bc64d88b4480af9ec1ddbced1adfa0f4b))
* moving a project keeps the time of people who reached it only through the old client ([2cf98e8](https://github.com/jeslage/track/commit/2cf98e8b49a6b471421f962e753aa3fa47ebdcfa))
* refuse project rows a client already covers, show direct roles, 404 on malformed URLs ([703671c](https://github.com/jeslage/track/commit/703671c08c80b7d6747e1c1765d9ec6a2083dc54))
* reject years below 100 in date params; edit keeps an unchanged time ([4cad8ad](https://github.com/jeslage/track/commit/4cad8ad4723728eeeb57c3b610535475c0f5b280))
* removing a member also deletes their uncollected device logins and invitations ([237be08](https://github.com/jeslage/track/commit/237be0849735d2a523ddebc8473657769045b5bd))
* **sync:** problems found in an independent review ([e3eb999](https://github.com/jeslage/track/commit/e3eb999e06cfa9c6eff96f2a587e1b56bca14df5))
* the Password card says what happened to the mail ([563fa0a](https://github.com/jeslage/track/commit/563fa0a89bcf8bea64971d33142d15a5f5ec722b))


### Performance Improvements

* **docker:** smaller image with production dependencies and only what runs ([70f4934](https://github.com/jeslage/track/commit/70f49342828181bb299c82c1372f5b06d48ba0aa))
