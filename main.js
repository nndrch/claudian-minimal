/* Claudian - Minimal — a quieter, minimal look for Claudian (plugin id: realclaudian).
   Source: https://github.com/nndrch/claudian-minimal

   styles.css carries the look, and most of it is always on.
   Settings → Claudian - Minimal has:
   - Toggles: tab names, the Minimal tab style, opening the linked note when you switch tabs,
     opening a Claudian tab when you open a note, hiding the welcome brand and greeting, hiding the message navigation buttons, wrapping long code lines, and
     the chat font. CSS switches are classes on
     <body> (cm-…).
   - Open by default: tool calls, thinking and "Worked for…" groups open
     by themselves in the newest reply of each chat.
   - Values: accent color, code and thinking text sizes, line height, message spacing,
     background strengths and height limits. They're set as CSS variables
     on <body> (--cm-…), which styles.css reads. Its fallbacks match the
     defaults below.

   Behaviour:
   - Tab names: a tab shows its linked note's name instead of the
     conversation title, wherever Claudian shows titles (its "Show tab
     titles by default" setting). A manual rename ("Rename tab…") wins
     while the tab keeps that conversation; a new conversation in the tab
     resets it.
   - Minimal tab style (on by default): tab states (current, working,
     needs you, done, failed) show as an accent-filled current tab and
     colored dots, instead of Claudian's underline, arc and corner marks
     (2.3.62+). Off: Claudian's marks; the underline takes the accent.
   - Open the note on tab switch (off by default): when you switch Claudian
     tabs, the tab's linked note is shown in the main area. A leaf that
     already shows the note is brought forward; otherwise the note opens in
     the most recent main-area leaf. Focus stays in the chat.
   - Tab for the opened note (off by default): when you open a note or
     canvas in Obsidian, Claudian switches to the tab linked to it. If no
     tab is, and the note stays active for a moment, the latest
     conversation linked to it is reopened, or a new tab linked to it is
     created. Notes that are already open get their tabs once Claudian's
     tabs have settled. Closing a note in Obsidian closes its tab (a tab
     that is working closes once its reply ends; closing the last tab leaves
     a fresh empty one; the conversation stays in the history). With more
     than one tab, empty tabs you're not on close by themselves, unless
     their note is open, and closing a Claudian tab closes its note's Obsidian tabs
     (not pinned ones, nor a note another Claudian tab still uses). The
     tab bar stays visible with a single tab, as Obsidian's does, and lists
     the tabs in the order of their notes in Obsidian (display only:
     Claudian's own order is private). A tab group's tabs stay together,
     where its first tab lands; moving tabs into and out of groups works,
     dragging doesn't.
   - Open in Claudian (on by default): right-click a folder or a file and
     choose "Open in Claudian". It switches to a tab linked to it, else
     reopens its latest conversation, else opens a new tab linked to it. A
     file also opens in the editor. Switching to a folder's tab reveals the
     folder in the file explorer when "Open the note on tab switch" is on.
     Folder tabs come first in the tab bar, A to Z.
   - Close other tabs: an item in Claudian's tab menu (right-click a tab)
     that closes every other tab. Tabs that are working stay open. If some
     have replies you haven't read, it asks first.
   - Compact from the context gauge: clicking the context usage gauge
     sends /compact in that tab, after a confirmation. Not while a reply
     is running. The gauge shows as disabled while the compact runs, and
     after it, empty, until the reply to your next message reports usage.
   - Task notifications: each one is opened once when it appears, so its
     text renders as Markdown (Claudian 2.3.33 only renders it on the
     first click). styles.css keeps it expanded.
   - Open by default: Claudian builds a block's content on its first
     click, so the plugin clicks each header once, without bubbling. A
     block it opened closes again when a newer reply starts in that chat.
   - Scrollable tables: wraps each chat table in div.claudian-table-scroll,
     the scroll container that styles.css sets up.

   Uses Claudian internals (tab manager, tab bar, CSS classes). Every hook
   is guarded: if an update changes them, the affected part stops and
   Claudian keeps working. */
'use strict';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Obsidian loads main.js as CommonJS, and this plugin has no build step.
const obsidian = require('obsidian');
const { PluginSettingTab, TFile, TFolder, Menu, Modal, Setting } = obsidian;

const VIEW_TYPE = 'claudian-view';
const CLAUDIAN_ID = 'realclaudian'; // Claudian's plugin id
const VIEW_WAIT_MS = 3000; // how long a freshly opened Claudian view gets to set up its tabs
const TABLE_WRAP = 'claudian-table-scroll';
const TABLE_SEL = '.claudian-message-content table';
const NOTIF_SEL = '.claudian-task-notification > .claudian-work-header[aria-expanded="false"]';
const NOTIF_CLASS = 'claudian-task-notification';
const WORK_HISTORY_CLASS = 'claudian-work-history';
// Markers that stand in for CSS has() selectors (see markNotification).
const RAW_TEXT = 'cm-raw-text';
const NOTIF_PATH = 'cm-notification-path';
const HOLDS_NOTIF = 'cm-holds-notification';
const FOLDER_REVEAL = 'cm-folder-reveal'; // a folder the plugin revealed: its flash uses the accent
const GAUGE_OFF = 'cm-gauge-off'; // a context gauge shown as disabled, during and after a compact
const FOLDER_REVEAL_MS = 3000; // longer than Obsidian's flash
const ASSISTANT_CLASS = 'claudian-message-assistant';
const POLL_MS = 1500;
const FOLLOW_DELAY_MS = 1500; // how long a note stays active before it gets a new tab
const FOLLOW_EXTENSIONS = new Set(['md', 'canvas']);
const FOLLOW_VIEW_TYPES = new Set(['markdown', 'canvas']);
const STARTUP_GRACE_MS = 4000; // before closing or catching up tabs after the plugin loads
const TABS_SETTLED_MS = 3000; // the tab count must stay unchanged this long before catching up
const PRUNE_GRACE_MS = 60000;
const COMPACT_POLL_MS = 500;
const COMPACT_START_MS = 5000; // a compact that hasn't started by then isn't waited for
const COMPACT_WAIT_MS = 10 * 60 * 1000;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const DEFAULTS = {
  tabNames: true,
  classicTabs: true,
  openNoteOnTabSwitch: false,
  tabsFollowNotes: false,
  folderChats: true,
  hideWelcome: true,
  hideNavButtons: false,
  openToolCalls: true,
  openThinking: true,
  openWorkGroups: true,
  accentMode: 'theme', // 'theme' | 'custom'
  accentColor: '#d97757', // used when accentMode is 'custom'; starts at Claudian's orange
  chatFont: 'interface', // a key of FONTS
  codeFontSize: 13, // px
  thinkingFontSize: 12, // px
  lineHeight: 1.5,
  messageGap: 12, // px
  wrapCode: false,
  codeBackground: 5, // % of the text color
  bubbleBackground: 5, // % of the text color
  maxToolOutput: 300, // px, 0 = no limit (Claudian's own limits)
  maxEditDiff: 300,
  maxThinking: 400,
  maxToolImage: 320,
};

// Blocks that can open by themselves. sel matches a closed header.
const OPEN_TYPES = [
  {
    key: 'openToolCalls',
    name: 'Tool calls',
    desc: 'Commands, file reads and searches, with their output.',
    sel: '.claudian-tool-call > .claudian-tool-header[aria-expanded="false"]',
  },
  {
    key: 'openThinking',
    name: 'Thinking',
    desc: 'The thinking text, while it streams and after.',
    sel: '.claudian-thinking-block > .claudian-thinking-header[aria-expanded="false"]',
  },
  {
    key: 'openWorkGroups',
    name: '"Worked for…" groups',
    desc: 'The steps of a finished reply, which Claudian folds away when the reply ends.',
    sel: '.claudian-work > .claudian-work-header[aria-expanded="false"]',
  },
];

const SWEEP_SEL = [TABLE_SEL, NOTIF_SEL, `.${NOTIF_CLASS}`, ...OPEN_TYPES.map((t) => t.sel)].join(', ');

const FONTS = {
  interface: { label: 'Interface font', value: '' },
  text: { label: 'Note font', value: 'var(--font-text)' },
  monospace: { label: 'Monospace font', value: 'var(--font-monospace)' },
};

// Number boxes. group: where they appear in the settings.
const NUMBERS = [
  {
    key: 'codeFontSize',
    group: 'appearance',
    name: 'Code text size',
    desc: "Inline code and code blocks. Claudian's own Chat font size setting scales this size and the one below.",
    min: 8,
    max: 32,
    decimals: 1,
    unit: 'px',
  },
  {
    key: 'thinkingFontSize',
    group: 'appearance',
    name: 'Thinking and timing text size',
    desc: 'The monospace thinking status and response timing.',
    min: 8,
    max: 32,
    decimals: 1,
    unit: 'px',
  },
  {
    key: 'lineHeight',
    group: 'appearance',
    name: 'Line height',
    desc: 'Space between the lines of a message, as a multiple of the text size.',
    min: 1,
    max: 3,
    decimals: 2,
    unit: '',
  },
  {
    key: 'messageGap',
    group: 'appearance',
    name: 'Space between messages',
    desc: 'The gap between one message and the next.',
    min: 0,
    max: 64,
    decimals: 0,
    unit: 'px',
  },
  {
    key: 'maxToolOutput',
    group: 'heights',
    name: 'Tool code and output',
    desc: 'The command or script of an open tool call, and its output.',
    min: 0,
    max: 5000,
    decimals: 0,
    unit: 'px',
  },
  {
    key: 'maxEditDiff',
    group: 'heights',
    name: 'File edit diffs',
    desc: 'The changes shown for a file write or edit.',
    min: 0,
    max: 5000,
    decimals: 0,
    unit: 'px',
  },
  {
    key: 'maxThinking',
    group: 'heights',
    name: 'Thinking',
    desc: 'The thinking text.',
    min: 0,
    max: 5000,
    decimals: 0,
    unit: 'px',
  },
  {
    key: 'maxToolImage',
    group: 'heights',
    name: 'Images in tool results',
    desc: 'Screenshots and other images a tool returns.',
    min: 0,
    max: 5000,
    decimals: 0,
    unit: 'px',
  },
];

const SLIDERS = [
  {
    key: 'codeBackground',
    name: 'Code background',
    desc: 'Shade behind inline code and code blocks, as a share of the text color.',
    min: 0,
    max: 20,
    unit: '%',
  },
  {
    key: 'bubbleBackground',
    name: 'Message bubble background',
    desc: 'Shade behind your messages, as a share of the text color.',
    min: 0,
    max: 20,
    unit: '%',
  },
];

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
};

const cssVars = (s) => {
  const custom = s.accentMode === 'custom' && HEX_COLOR.test(s.accentColor);
  const px = (v) => `${v}px`;
  const limit = (v) => (v > 0 ? `${v}px` : 'none');
  return {
    '--cm-code-font-size': px(s.codeFontSize),
    '--cm-thinking-font-size': px(s.thinkingFontSize),
    '--cm-line-height': String(s.lineHeight),
    '--cm-message-gap': px(s.messageGap),
    '--cm-chat-font-family': (FONTS[s.chatFont] || FONTS.interface).value,
    '--cm-code-bg': `${s.codeBackground}%`,
    '--cm-bubble-bg': `${s.bubbleBackground}%`,
    '--cm-max-tool-output': limit(s.maxToolOutput),
    '--cm-max-edit-diff': limit(s.maxEditDiff),
    '--cm-max-thinking': limit(s.maxThinking),
    '--cm-max-tool-image': limit(s.maxToolImage),
    // Empty removes the variable, so styles.css falls back to the theme accent.
    '--cm-accent': custom ? s.accentColor : '',
    '--cm-accent-rgb': custom ? hexToRgb(s.accentColor) : '',
  };
};

const bodyClasses = (s) => {
  return {
    'cm-classic-tabs': s.classicTabs,
    'cm-hide-welcome': s.hideWelcome,
    'cm-hide-nav': s.hideNavButtons,
    'cm-chat-font': s.chatFont !== 'interface',
    'cm-wrap-code': s.wrapCode,
  };
};

const CSS_VARS = Object.keys(cssVars(DEFAULTS));
const BODY_CLASSES = Object.keys(bodyClasses(DEFAULTS));

// A number typed in a box, within the box's range and rounded to its
// decimals. Returns null for anything else, so the box keeps its last
// good value.
const parseNumber = (def, value) => {
  const text = String(value).replace(',', '.').trim();
  if (text === '') return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < def.min || n > def.max) return null;
  const f = 10 ** def.decimals;
  return Math.round(n * f) / f;
};

const formatNumber = (def, v) => {
  return def.unit ? `${v} ${def.unit}` : String(v);
};

// Keeps only known settings with the right type, and clamps numbers.
const sanitize = (raw) => {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of Object.keys(DEFAULTS)) {
    const v = raw[key];
    const def = DEFAULTS[key];
    if (typeof def === 'boolean') {
      if (typeof v === 'boolean') out[key] = v;
    } else if (typeof def === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const box = NUMBERS.find((x) => x.key === key);
      const slider = SLIDERS.find((x) => x.key === key);
      if (box) out[key] = parseNumber(box, Math.min(box.max, Math.max(box.min, v)));
      else if (slider) out[key] = Math.min(slider.max, Math.max(slider.min, Math.round(v)));
    } else if (key === 'accentMode') {
      if (v === 'theme' || v === 'custom') out[key] = v;
    } else if (key === 'accentColor') {
      if (typeof v === 'string' && HEX_COLOR.test(v)) out[key] = v.toLowerCase();
    } else if (key === 'chatFont') {
      if (typeof v === 'string' && FONTS[v]) out[key] = v;
    }
  }
  return out;
};

class ClaudianMinimalSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  // Declarative settings (Obsidian 1.13+): Obsidian renders them and indexes
  // them for its settings search. Values go through getControlValue and
  // setControlValue, which use the plugin's own storage. Number boxes and
  // sliders render their own row, to keep their restore-default buttons.
  getSettingDefinitions() {
    const p = this.plugin;
    const toggle = (key, name, desc) => ({ name, desc, control: { type: 'toggle', key } });
    const fontOptions = {};
    for (const [key, font] of Object.entries(FONTS)) fontOptions[key] = font.label;
    return [
      toggle(
        'tabNames',
        'Name tabs after the linked note',
        "Show the linked note's name on each chat tab instead of the conversation title. Tabs show titles when Claudian's \"Show tab titles by default\" setting is on. A manual rename wins until the tab starts a new conversation."
      ),
      toggle(
        'classicTabs',
        'Minimal tab style',
        "Show tab states the Minimal way: the current tab filled in the accent, and a colored dot on tabs that are working (dark), need you (orange), are done (green) or failed (red). Off: Claudian's own marks, an underline on the current tab, an arc around a working tab and corner marks."
      ),
      toggle(
        'openNoteOnTabSwitch',
        'Open the linked note when switching tabs',
        "When you switch to another chat tab, show that tab's linked note in the main area. A tab that already shows the note is brought forward instead of opening it twice. Tabs without a linked note change nothing."
      ),
      toggle(
        'tabsFollowNotes',
        'Open a Claudian tab when opening a note',
        "Keeps Claudian's tabs and your open notes in step. Opening a note or canvas switches to its tab; with none, and once the note stays open for a moment, its latest conversation reopens or a new tab starts. Notes already open get tabs too. Closing a note closes its tab (one that is working closes when its reply ends; the last one is replaced by an empty tab), and with more than one tab, empty tabs you're not on close, and closing a tab closes its note (not a pinned one). The tab bar shows even with a single tab and follows Obsidian's tab order. Conversations stay in the history."
      ),
      toggle(
        'folderChats',
        'Open in Claudian from the file menu',
        'Adds "Open in Claudian" to the right-click menu of folders and files. It switches to the chat tab linked to it; with none, its latest conversation reopens or a new tab starts, linked to it. A file also opens in the editor. With "Open the linked note when switching tabs" on, switching to a folder\'s tab reveals the folder in the file explorer. Folder tabs come first in the tab bar, A to Z.'
      ),
      toggle('hideWelcome', 'Hide the welcome brand and greeting', 'Hide the Claudian name and the greeting on the empty chat screen.'),
      toggle(
        'hideNavButtons',
        'Hide the message navigation buttons',
        "Hide the floating buttons on the chat's right edge: scroll to top, previous message, outline, next message and scroll to bottom. Scrolling by hand still works."
      ),
      {
        type: 'group',
        heading: 'Open by default',
        items: [
          {
            name: 'Only in the newest reply',
            desc: 'These blocks open by themselves in the newest reply of each chat and close again when a newer reply starts. A block you close yourself stays closed.',
          },
          ...OPEN_TYPES.map((t) => toggle(t.key, t.name, t.desc)),
        ],
      },
      {
        type: 'group',
        heading: 'Appearance',
        items: [
          {
            name: 'Accent color',
            desc: "Used for buttons, highlights and the current tab's underline.",
            control: { type: 'dropdown', key: 'accentMode', options: { theme: 'Theme accent', custom: 'Custom color' } },
          },
          {
            name: 'Custom accent color',
            desc: 'The color to use instead of the theme accent.',
            visible: () => p.settings.accentMode === 'custom',
            control: { type: 'color', key: 'accentColor' },
          },
          {
            name: 'Chat font',
            desc: 'Font for the messages. Code stays monospace.',
            control: { type: 'dropdown', key: 'chatFont', options: fontOptions },
          },
          ...NUMBERS.filter((x) => x.group === 'appearance').map((def) => this.numberRow(def)),
          toggle('wrapCode', 'Wrap long code lines', 'Long lines in code blocks wrap instead of scrolling sideways.'),
          ...SLIDERS.map((def) => this.sliderRow(def)),
        ],
      },
      {
        type: 'group',
        heading: 'Height limits',
        items: [
          { name: 'How the limits work', desc: 'Taller content scrolls inside its box. A limit of 0 removes it.' },
          ...NUMBERS.filter((x) => x.group === 'heights').map((def) => this.numberRow(def)),
        ],
      },
    ];
  }

  getControlValue(key) {
    return this.plugin.settings[key];
  }

  async setControlValue(key, value) {
    if (key === 'accentColor') {
      if (!HEX_COLOR.test(String(value))) return;
      value = String(value).toLowerCase();
    }
    await this.plugin.update({ [key]: value });
    // The custom color row only shows for a custom accent.
    if (key === 'accentMode') this.refreshDomState();
  }

  // A number box with its unit, and a button that restores the plugin default.
  numberRow(def) {
    const p = this.plugin;
    return {
      name: def.name,
      desc: `${def.desc} Default ${formatNumber(def, DEFAULTS[def.key])}.`,
      render: (setting) => {
        let box = null;
        setting.addText((t) => {
          box = t;
          t.inputEl.type = 'number';
          t.inputEl.min = String(def.min);
          t.inputEl.max = String(def.max);
          t.inputEl.step = 'any';
          t.inputEl.addClass('cm-number-input');
          t.setValue(String(p.settings[def.key]));
          t.onChange((value) => {
            const n = parseNumber(def, value);
            if (n !== null) p.update({ [def.key]: n });
          });
          // Leaving the box with an empty or out-of-range value shows the value in use again.
          t.inputEl.addEventListener('blur', () => t.setValue(String(p.settings[def.key])));
        });
        if (def.unit) setting.controlEl.createSpan({ text: def.unit, cls: 'cm-number-unit' });
        setting.addExtraButton((b) =>
          b
            .setIcon('rotate-ccw')
            .setTooltip('Restore default')
            .onClick(async () => {
              await p.update({ [def.key]: DEFAULTS[def.key] });
              if (box) box.setValue(String(DEFAULTS[def.key]));
            })
        );
      },
    };
  }

  // A slider, with a button that restores the plugin default.
  sliderRow(def) {
    const p = this.plugin;
    return {
      name: def.name,
      desc: `${def.desc} Default ${DEFAULTS[def.key]}${def.unit}.`,
      render: (setting) => {
        let slider = null;
        setting.addSlider((s) => {
          slider = s;
          s.setLimits(def.min, def.max, 1)
            .setValue(p.settings[def.key])
            .setDynamicTooltip()
            .onChange((v) => p.update({ [def.key]: v }));
        });
        setting.addExtraButton((b) =>
          b
            .setIcon('rotate-ccw')
            .setTooltip('Restore default')
            .onClick(async () => {
              await p.update({ [def.key]: DEFAULTS[def.key] });
              if (slider) slider.setValue(DEFAULTS[def.key]);
            })
        );
      },
    };
  }
}

module.exports = class ClaudianMinimalPlugin extends obsidian.Plugin {
  async onload() {
    const saved = (await this.loadData()) || {};
    this.settings = Object.assign({}, DEFAULTS, sanitize(saved.settings));
    this.labelOwners = saved.labelOwners && typeof saved.labelOwners === 'object' ? saved.labelOwners : {};
    this.hookedManagers = new Set();
    this.switchManagers = new Set(); // tab managers whose switchToTab is wrapped
    this.closeManagers = new Set(); // tab managers whose closeTab is wrapped
    this.tabBarViews = new Set(); // views whose tab bar shows with a single tab
    this.moveBars = new Map(); // tab bar → its own onTabMove, while wrapped
    this.dragViews = new WeakSet(); // views whose tab drags are checked
    this.gauges = new Map(); // tab → 'compacting' | 'compacted', while its gauge shows disabled
    this.revealSeq = 0;
    this.syncing = 0; // > 0 while the plugin itself switches or creates a tab
    this.prevOpen = null; // note paths open in Obsidian at the last check
    this.caughtUp = false; // notes already open have been given tabs
    this.lastTabCount = 0;
    this.tabCountSince = Date.now();
    this.syncBusy = false;
    this.pendingClose = new Map(); // tab id → note path, closing once the reply ends
    this.creating = new Set(); // note paths that are getting a tab right now
    this.lcPatch = null; // the linked-content prototype while it no longer follows the active note
    this.signatures = new WeakMap();
    this.openedButtons = new WeakSet(); // task notification headers already clicked
    this.openedBlocks = new WeakSet(); // block headers already opened once
    this.autoOpened = new Map(); // header → OPEN_TYPES key, for blocks the plugin opened
    this.warned = new Set();
    this.loadedAt = Date.now();

    this.addSettingTab(new ClaudianMinimalSettingTab(this.app, this));
    this.applyStyles();
    this.registerEvent(
      this.app.workspace.on('window-open', (win) => {
        this.applyStyles(win.doc);
        this.registerDomEvent(win.doc, 'click', (evt) => this.onMeterClick(evt));
      })
    );
    this.registerDomEvent(document, 'click', (evt) => this.onMeterClick(evt));

    this.observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        // A notification body stops being raw text once its Markdown renders.
        const t = m.target;
        if (t.classList && t.classList.contains(RAW_TEXT) && t.firstElementChild) t.classList.remove(RAW_TEXT);
        for (const node of m.addedNodes) this.sweep(node);
      }
    });
    this.observer.observe(document.body, { childList: true, subtree: true });
    this.sweep(document.body);

    this.app.workspace.onLayoutReady(() => this.tick());
    this.registerEvent(this.app.workspace.on('layout-change', () => this.tick()));
    this.registerEvent(
      this.app.workspace.on('file-open', (file) => {
        this.tickSoon(250);
        this.noteOpened(file);
      })
    );
    this.registerEvent(this.app.vault.on('rename', () => this.tickSoon(800)));
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => this.extendFileMenu(menu, file)));
    this.registerInterval(window.setInterval(() => this.tick(), POLL_MS));
    this.hookTabMenu();
  }

  onunload() {
    this.unloading = true;
    this.unhookTabMenu();
    if (this.observer) this.observer.disconnect();
    window.clearTimeout(this.tickTimer);
    window.clearTimeout(this.followTimer);
    if (this.saveTimer) {
      window.clearTimeout(this.saveTimer);
      this.flush();
    }
    this.unhookAll();
    this.unhookSwitch();
    this.unhookClose();
    this.unhookTabBar();
    this.unhookTabMoves();
    this.unfreezeAll();
    for (const tab of [...this.gauges.keys()]) this.enableGauge(tab);
    const clear = {};
    for (const name of CSS_VARS) clear[name] = '';
    for (const doc of this.documents()) {
      for (const el of doc.querySelectorAll(`.${RAW_TEXT}, .${NOTIF_PATH}, .${FOLDER_REVEAL}, .${GAUGE_OFF}`)) {
        el.classList.remove(RAW_TEXT, NOTIF_PATH, HOLDS_NOTIF, FOLDER_REVEAL, GAUGE_OFF);
      }
      for (const cls of BODY_CLASSES) doc.body.classList.remove(cls);
      this.setVars(doc.body, clear);
    }
    this.autoOpened.clear();
  }

  // ── Settings and styles ───────────────────────────────────────

  async update(patch) {
    const before = Object.assign({}, this.settings);
    Object.assign(this.settings, patch);
    this.applyStyles();
    // The tab bar wrapper serves both tab names and the tab order.
    const barBefore = before.tabNames || before.tabsFollowNotes;
    const barAfter = this.settings.tabNames || this.settings.tabsFollowNotes;
    if (before.tabNames !== this.settings.tabNames || before.tabsFollowNotes !== this.settings.tabsFollowNotes) {
      if (barAfter) {
        this.signatures = new WeakMap(); // redraw the tab bars
        this.tick();
      } else if (barBefore) this.unhookAll();
    }
    if ('openNoteOnTabSwitch' in patch && before.openNoteOnTabSwitch !== this.settings.openNoteOnTabSwitch) {
      if (this.settings.openNoteOnTabSwitch) this.tick();
      else this.unhookSwitch();
    }
    if ('tabsFollowNotes' in patch && before.tabsFollowNotes !== this.settings.tabsFollowNotes) {
      if (this.settings.tabsFollowNotes) {
        this.prevOpen = null;
        this.caughtUp = false;
        this.tick();
      } else {
        window.clearTimeout(this.followTimer);
        this.unfreezeAll();
        this.unhookClose();
        this.unhookTabBar();
      }
    }
    for (const t of OPEN_TYPES) {
      if (!(t.key in patch) || before[t.key] === this.settings[t.key]) continue;
      if (this.settings[t.key]) {
        for (const doc of this.documents()) this.sweep(doc.body);
      } else {
        this.closeAutoOpened((key) => key === t.key);
      }
    }
    window.clearTimeout(this.saveTimer);
    this.saveTimer = null;
    try {
      await this.persist();
    } catch (e) {
      this.warn('save', e);
    }
  }

  // The main window plus every popout window that holds a leaf.
  documents() {
    const docs = new Set([document]);
    try {
      this.app.workspace.iterateAllLeaves((leaf) => {
        const doc = leaf.view && leaf.view.containerEl && leaf.view.containerEl.ownerDocument;
        if (doc) docs.add(doc);
      });
    } catch (e) {
      this.warn('documents', e);
    }
    return docs;
  }

  applyStyles(doc) {
    const vars = cssVars(this.settings);
    const classes = bodyClasses(this.settings);
    for (const d of doc ? [doc] : this.documents()) {
      if (!d || !d.body) continue;
      for (const [cls, on] of Object.entries(classes)) d.body.classList.toggle(cls, on);
      this.setVars(d.body, vars);
    }
  }

  setVars(el, vars) {
    if (typeof el.setCssProps === 'function') {
      el.setCssProps(vars);
      return;
    }
    for (const [name, value] of Object.entries(vars)) el.style.setProperty(name, value);
  }

  // ── Claudian views ─────────────────────────────────────────────

  views() {
    const out = [];
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      const view = leaf.view;
      if (view && view.tabManager && view.tabBar && typeof view.updateTabBar === 'function') out.push(view);
    }
    return out;
  }

  identities(view) {
    const tm = view.tabManager;
    const list = typeof tm.getTabIdentities === 'function' ? tm.getTabIdentities() : null;
    return Array.isArray(list) ? list : [];
  }

  tickSoon(ms) {
    window.clearTimeout(this.tickTimer);
    this.tickTimer = window.setTimeout(() => this.tick(), ms);
  }

  tick() {
    this.closeAutoOpened((key, header) => !this.isLatestReply(header));
    let views;
    try {
      views = this.views();
    } catch (e) {
      this.warn('views', e);
      return;
    }
    for (const tm of this.hookedManagers) {
      if (!views.some((v) => v.tabManager === tm)) this.hookedManagers.delete(tm);
    }
    for (const v of this.tabBarViews) {
      if (!views.includes(v)) this.tabBarViews.delete(v);
    }
    for (const set of [this.switchManagers, this.closeManagers]) {
      for (const tm of set) {
        if (!views.some((v) => v.tabManager === tm)) set.delete(tm);
      }
    }
    const tabNames = this.settings.tabNames;
    const tabIds = new Set();
    for (const view of views) {
      try {
        if (this.settings.openNoteOnTabSwitch) this.hookSwitch(view);
        if (this.settings.tabsFollowNotes) {
          this.freezeDrafts(view);
          this.hookClose(view);
          this.hookTabBar(view);
        }
        this.guardTabMoves(view);
        if (tabNames || this.settings.tabsFollowNotes) {
          this.hook(view);
          const idents = this.identities(view);
          if (tabNames) {
            this.syncLabels(view);
            for (const i of idents) tabIds.add(i.id);
          }
          // Redraw when a tab, its name or its note changes, or when the
          // notes' order in Obsidian does.
          const order = this.settings.tabsFollowNotes ? [...this.openNotePaths()] : [];
          const sig = JSON.stringify([
            idents.map((i) => [i.id, i.label || '', i.conversationId || '', this.linkedPath(view, i) || '']),
            order,
          ]);
          if (this.signatures.get(view) !== sig) {
            this.signatures.set(view, sig);
            view.updateTabBar();
          }
        }
        // Popout windows aren't covered by the observer on the main window.
        if (view.containerEl && view.containerEl.ownerDocument !== document) this.sweep(view.containerEl);
      } catch (e) {
        this.warn('tick', e);
      }
    }
    if (tabIds.size > 0 && Date.now() - this.loadedAt > PRUNE_GRACE_MS) this.prune(tabIds);
    if (this.settings.tabsFollowNotes && views[0]) this.syncTabsWithNotes(views[0]);
  }

  // ── Close other tabs ───────────────────────────────────────────

  // Claudian builds its tab menu with Obsidian's Menu and opens it with
  // showAtMouseEvent. The wrapper adds an item when the menu was opened on a
  // Claudian tab; every other menu passes through untouched.
  hookTabMenu() {
    const proto = Menu && Menu.prototype;
    if (!proto || typeof proto.showAtMouseEvent !== 'function' || this.menuPatch) return;
    const original = proto.showAtMouseEvent;
    const plugin = this;
    const wrapped = function (evt) {
      try {
        plugin.extendTabMenu(this, evt);
      } catch (e) {
        plugin.warn('menu', e);
      }
      return original.call(this, evt);
    };
    proto.showAtMouseEvent = wrapped;
    this.menuPatch = { proto, original, wrapped };
  }

  unhookTabMenu() {
    const patch = this.menuPatch;
    if (!patch) return;
    this.menuPatch = null;
    if (patch.proto.showAtMouseEvent === patch.wrapped) patch.proto.showAtMouseEvent = patch.original;
  }

  extendTabMenu(menu, evt) {
    const target = evt && evt.target;
    const badge = target && typeof target.closest === 'function' ? target.closest('.claudian-tab-badge') : null;
    if (!badge || !badge.parentElement) return;
    const view = this.views().find((v) => v.containerEl && v.containerEl.contains(badge));
    if (!view) return;
    const tm = view.tabManager;
    if (typeof tm.getTabBarItems !== 'function' || typeof tm.closeTab !== 'function') return;
    const items = tm.getTabBarItems();
    const id = this.badgeTabId(view, badge, items);
    const item = Array.isArray(items) ? items.find((i) => i.id === id) : null;
    if (!item || items.length < 2) return;
    menu.addItem((i) =>
      i
        .setTitle('Close other tabs')
        .setIcon('x-square')
        .onClick(() => this.closeOtherTabs(view, item.id))
    );
  }

  // The tab a badge stands for. Claudian 2.3.62+ keys its badges by tab id
  // (badgeEls), and a group's name is a badge too, which stands for no tab.
  // Older Claudian has one badge per tab, in the items' order.
  badgeTabId(view, badge, items) {
    if (badge.classList.contains('claudian-tab-group')) return null;
    const els = view.tabBar && view.tabBar.badgeEls;
    if (els instanceof Map) {
      for (const [key, el] of els) if (el === badge) return key;
      return null;
    }
    if (!Array.isArray(items) || items.some((i) => i.group)) return null;
    const badges = [...badge.parentElement.querySelectorAll('.claudian-tab-badge')];
    const item = items[badges.indexOf(badge)];
    return item ? item.id : null;
  }

  // ── Tab order ──────────────────────────────────────────────────

  // True while the plugin orders this view's tab bar: note tabs follow
  // Obsidian's tab order, folder tabs come first. Claudian 2.3.42+ also lets
  // you drag tabs or move them from the tab menu; that order would be undone
  // on the next redraw, so moving is turned off while the plugin orders.
  ordersTabs(view) {
    if (!this.hookedManagers.has(view.tabManager)) return false;
    if (this.settings.tabsFollowNotes) return true;
    if (!this.settings.folderChats) return false;
    return this.identities(view).some((i) => {
      const path = this.linkedPath(view, i);
      return !!path && this.app.vault.getAbstractFileByPath(path) instanceof TFolder;
    });
  }

  // Drags start on a pointerdown on a badge (a group's name included). A
  // capture listener on the view stops it from reaching the badge while the
  // plugin orders, so the badge doesn't lift; clicks, middle clicks and the
  // menu are separate events. onTabMove is wrapped too, for any other path
  // to Claudian's move. A move that puts a tab into a group or takes it out
  // (2.3.62+: "Move to group", "Leave group") still goes through; the
  // plugin keeps each group's tabs together (keepGroupsTogether).
  guardTabMoves(view) {
    const bar = view.tabBar;
    const cbs = bar && bar.callbacks;
    if (cbs && typeof cbs.onTabMove === 'function' && !this.moveBars.has(bar)) {
      const original = cbs.onTabMove;
      this.moveBars.set(bar, original);
      cbs.onTabMove = (...args) => {
        if (this.ordersTabs(view) && !this.changesGroup(view, args[0], args[2])) return;
        return original.apply(cbs, args);
      };
    }
    if (!this.dragViews.has(view) && view.containerEl && typeof cbs?.onTabMove === 'function') {
      this.dragViews.add(view);
      this.registerDomEvent(
        view.containerEl,
        'pointerdown',
        (evt) => {
          const t = evt.target;
          if (evt.button !== 0 || !t || typeof t.closest !== 'function' || !t.closest('.claudian-tab-badge')) return;
          if (this.ordersTabs(view)) evt.stopPropagation();
        },
        { capture: true }
      );
    }
  }

  // True when moving the tab into `group` (null: out of any) changes which
  // group it's in. Older Claudian passes no group: never.
  changesGroup(view, tabId, group) {
    if (group === undefined) return false;
    const tm = view.tabManager;
    const items = typeof tm.getTabBarItems === 'function' ? tm.getTabBarItems() : null;
    const item = Array.isArray(items) ? items.find((i) => i.id === tabId) : null;
    if (!item) return false;
    const from = (item.group && item.group.id) || null;
    const to = (group && group.id) || null;
    return from !== to;
  }

  unhookTabMoves() {
    for (const [bar, original] of this.moveBars) {
      try {
        if (bar.callbacks) bar.callbacks.onTabMove = original;
      } catch {
        /* ignore */
      }
    }
    this.moveBars.clear();
  }

  // Tabs that are working stay open. Tabs with replies you haven't read
  // (Claudian's review and action-required states) need a confirmation.
  closeOtherTabs(view, keepId) {
    const tm = view.tabManager;
    const items = tm.getTabBarItems().filter((i) => i.id !== keepId);
    const closable = items.filter((i) => !(typeof tm.isTabWorking === 'function' && tm.isTabWorking(i.id)));
    if (closable.length === 0) return;
    const unread = closable.filter((i) => i.attention && (i.attention.kind === 'review' || i.attention.kind === 'action-required'));
    const run = () =>
      this.guarded(async () => {
        for (const i of closable) await tm.closeTab(i.id);
      });
    if (unread.length === 0) {
      run();
      return;
    }
    new ConfirmModal(this.app, {
      title: `Close ${closable.length} other ${closable.length === 1 ? 'tab' : 'tabs'}?`,
      body:
        unread.length === 1
          ? "One of them has a reply you haven't read. The conversation stays in the history."
          : `${unread.length} of them have replies you haven't read. The conversations stay in the history.`,
      confirm: 'Close tabs',
      onConfirm: run,
    }).open();
  }

  // ── Open in Claudian ───────────────────────────────────────────

  // Every file and every folder but the vault root gets the item, whatever
  // the note-following setting. Claudian's own "Add to Claudian" only covers
  // files, and pastes a mention instead of linking.
  extendFileMenu(menu, file) {
    if (!this.settings.folderChats) return;
    if (!(file instanceof TFile) && !(file instanceof TFolder && !file.isRoot())) return;
    let added = null;
    menu.addItem((i) => {
      added = i;
      i.setTitle('Open in Claudian')
        .setIcon('message-square')
        .onClick(() => this.openChatFor(file));
    });
    this.placeBeforeTerminal(menu, added);
  }

  // The Terminal plugin's "Open in terminal" items share the item's section
  // and come first, so the item moves up to lead that group.
  placeBeforeTerminal(menu, item) {
    try {
      const items = menu.items;
      if (!item || !Array.isArray(items)) return;
      const title = (i) => (i && i.titleEl && i.titleEl.textContent) || '';
      const first = items.findIndex((i) => i !== item && title(i).startsWith('Open in terminal'));
      const own = items.indexOf(item);
      if (first < 0 || own < first) return;
      items.splice(own, 1);
      items.splice(first, 0, item);
      item.setSection(items[first + 1].section || '');
    } catch (e) {
      this.warn('file menu', e);
    }
  }

  async openChatFor(file) {
    const path = file.path;
    this.syncing++; // mutes the note-following and the reveal on tab switch
    try {
      const view = await this.claudianView();
      if (!view) throw new Error('no Claudian view');
      const tm = view.tabManager;
      const existing = this.tabFor(view, path);
      if (existing) {
        if (existing !== tm.getActiveTabId()) await tm.switchToTab(existing);
      } else {
        if (typeof tm.createTab !== 'function') throw new Error('tabManager.createTab is missing');
        if (typeof tm.canCreateTab === 'function' && !tm.canCreateTab()) {
          new obsidian.Notice("Claudian can't open another tab right now.");
          return;
        }
        // The latest conversation linked to it, in a new tab, or a new empty
        // tab linked to it explicitly, so it doesn't follow the active note.
        const conv = this.latestConversation(view, path);
        const made = await tm.createTab(conv ? conv.id : null, null, { activate: true });
        if (!conv) {
          const tab = made && made.linkedContent ? made : typeof tm.getActiveTab === 'function' ? tm.getActiveTab() : null;
          const lc = tab && tab.linkedContent;
          if (!lc || typeof lc.selectExplicit !== 'function') throw new Error('linkedContent.selectExplicit is missing');
          lc.selectExplicit(path);
        }
      }
      // A file opens next to the chat, so the two stay paired.
      if (file instanceof TFile) await this.openBeside(view, file);
      // Brings the chat forward and puts the cursor in the input.
      await this.app.workspace.revealLeaf(view.leaf);
      // Opening the file can make its leaf active after the chat took focus.
      const ws = this.app.workspace;
      if (ws.activeLeaf !== view.leaf) {
        ws.setActiveLeaf(view.leaf, { focus: true });
        if (typeof view.focusActiveInput === 'function') view.focusActiveInput();
      }
    } catch (e) {
      this.warn('open in claudian', e);
      new obsidian.Notice("Couldn't open this in Claudian. This Claudian version may not be supported yet.");
    } finally {
      this.syncing--;
    }
  }

  // Brings forward a leaf that already shows the file, else opens it in the
  // most recent main-area leaf. Files Obsidian has no viewer for are skipped.
  async openBeside(view, file) {
    const registry = this.app.viewRegistry;
    if (registry && typeof registry.isExtensionRegistered === 'function' && !registry.isExtensionRegistered(file.extension)) return;
    await this.revealFile(view, file, ++this.revealSeq);
  }

  // The first Claudian view, opened if there is none yet. A chat view that
  // hasn't loaded yet (Obsidian defers hidden tabs) counts as none.
  async claudianView() {
    let view = this.views()[0];
    if (view) return view;
    if (!(await this.openClaudian())) return null;
    const until = Date.now() + VIEW_WAIT_MS;
    while (!(view = this.views()[0]) && Date.now() < until) {
      await new Promise((r) => window.setTimeout(r, 100));
    }
    return view || null;
  }

  // Opens Claudian's chat view the way its ribbon button does, with
  // plugin.views.activateView() (Claudian 2.3.42–2.3.48). Its "Toggle chat
  // view" command is the fallback: with no chat view loaded, it opens one.
  // Returns false when neither is there.
  async openClaudian() {
    const plugins = this.app.plugins;
    const claudian = plugins && typeof plugins.getPlugin === 'function' ? plugins.getPlugin(CLAUDIAN_ID) : null;
    if (!claudian) return false;
    const views = claudian.views;
    if (views && typeof views.activateView === 'function') {
      await views.activateView();
      return true;
    }
    const commands = this.app.commands;
    return !!(commands && typeof commands.executeCommandById === 'function' && commands.executeCommandById(`${CLAUDIAN_ID}:open-view`));
  }

  // Expands the folder's parents and highlights it in the file explorer,
  // showing the explorer if its sidebar is collapsed. Obsidian's
  // revealInFolder makes the explorer the active leaf a frame later, so the
  // chat gets the active leaf and the focus back afterwards.
  async revealFolder(view, folder) {
    const ws = this.app.workspace;
    const leaf = ws.getLeavesOfType('file-explorer')[0];
    const explorer = leaf && leaf.view;
    if (!explorer || typeof explorer.revealInFolder !== 'function') return;
    const doc = (view.containerEl && view.containerEl.ownerDocument) || document;
    const focused = doc.activeElement;
    if (typeof ws.revealLeaf === 'function') await ws.revealLeaf(leaf);
    explorer.revealInFolder(folder);
    const item = explorer.fileItems && explorer.fileItems[folder.path];
    const el = item && item.selfEl;
    if (el && el.classList) {
      el.classList.add(FOLDER_REVEAL);
      window.setTimeout(() => el.classList.remove(FOLDER_REVEAL), FOLDER_REVEAL_MS);
    }
    window.setTimeout(() => {
      try {
        if (ws.activeLeaf !== leaf) return; // you moved on
        ws.setActiveLeaf(view.leaf, { focus: false });
        if (focused && view.containerEl.contains(focused) && typeof focused.focus === 'function') focused.focus();
      } catch (e) {
        this.warn('reveal', e);
      }
    }, 100);
  }

  // ── Compact from the context gauge ─────────────────────────────

  onMeterClick(evt) {
    const target = evt.target;
    const meter = target && typeof target.closest === 'function' ? target.closest('.claudian-context-meter') : null;
    if (!meter) return;
    try {
      const view = this.views().find((v) => v.containerEl && v.containerEl.contains(meter));
      if (!view) return;
      const tm = view.tabManager;
      const tabs = typeof tm.getAllTabs === 'function' ? tm.getAllTabs() : [];
      const owns = (t) => t && t.dom && Object.values(t.dom).some((el) => el && typeof el.contains === 'function' && el.contains(meter));
      const tab = tabs.find(owns) || (typeof tm.getActiveTab === 'function' ? tm.getActiveTab() : null);
      if (!tab) return;
      evt.preventDefault();
      // A disabled gauge does nothing; its tooltip says why.
      if (this.gauges.has(tab)) return;
      this.compactTab(view, tab);
    } catch (e) {
      this.warn('compact', e);
    }
  }

  compactTab(view, tab) {
    const tm = view.tabManager;
    const input = tab.controllers && tab.controllers.inputController;
    const inputEl = tab.dom && tab.dom.inputEl;
    if (!input || typeof input.sendMessage !== 'function' || !inputEl) return;
    if ((typeof tm.isTabWorking === 'function' && tm.isTabWorking(tab.id)) || (tab.state && tab.state.isStreaming)) {
      new obsidian.Notice('Wait for the reply to finish, then compact.');
      return;
    }
    const messages = tab.state && Array.isArray(tab.state.messages) ? tab.state.messages.length : 0;
    if (messages === 0) {
      new obsidian.Notice('Nothing to compact yet.');
      return;
    }
    new ConfirmModal(this.app, {
      title: 'Compact this conversation?',
      body: "Claude replaces the conversation so far with a summary, to free context. You can't undo this.",
      confirm: 'Compact',
      onConfirm: () => {
        this.sendCompact(tm, tab, input, inputEl).catch((e) => this.warn('compact', e));
      },
    }).open();
  }

  // Sends /compact the way Enter does, then puts back what you had typed.
  async sendCompact(tm, tab, input, inputEl) {
    if ((typeof tm.isTabWorking === 'function' && tm.isTabWorking(tab.id)) || (tab.state && tab.state.isStreaming)) {
      new obsidian.Notice('Wait for the reply to finish, then compact.');
      return;
    }
    const state = tab.state;
    const from = state && Array.isArray(state.messages) ? state.messages.length : 0;
    const convId = state ? state.currentConversationId : null;
    const typed = typeof inputEl.value === 'string' ? inputEl.value : '';
    this.disableGauge(tab, 'compacting');
    inputEl.value = '/compact';
    try {
      await input.sendMessage();
    } catch (e) {
      this.enableGauge(tab);
      throw e;
    } finally {
      if (typed && inputEl.value === '') inputEl.value = typed;
    }
    await this.followCompact(tm, tab, from, convId);
  }

  // The gauge stays disabled while the compact runs. Claude reports no usage
  // after a compact, so Claudian would keep the old reading: once the compact
  // has landed, the gauge empties and stays disabled until the reply to your
  // next message reports usage. A compact that fails or never starts gives
  // the gauge back as it was.
  async followCompact(tm, tab, from, convId) {
    const state = tab.state;
    const sleep = () => new Promise((r) => window.setTimeout(r, COMPACT_POLL_MS));
    const alive = () =>
      !this.unloading &&
      this.gauges.has(tab) &&
      !!state &&
      state.currentConversationId === convId &&
      (typeof tm.getTab !== 'function' || !!tm.getTab(tab.id));
    const busy = () => (typeof tm.isTabWorking === 'function' && tm.isTabWorking(tab.id)) || !!state.isStreaming;
    const holdsCompact = (m) => m && Array.isArray(m.contentBlocks) && m.contentBlocks.some((b) => b && b.type === 'context_compacted');
    // Index right after the message that holds the compact, or -1 before it lands.
    const landedAt = () => {
      const msgs = Array.isArray(state.messages) ? state.messages : [];
      for (let i = msgs.length - 1; i >= from; i--) if (holdsCompact(msgs[i])) return i + 1;
      return -1;
    };
    try {
      const started = Date.now();
      let sawBusy = false;
      let mark = -1;
      while (alive()) {
        mark = landedAt();
        if (mark >= 0) break;
        if (busy()) sawBusy = true;
        else if (sawBusy || Date.now() - started > COMPACT_START_MS) return;
        if (Date.now() - started > COMPACT_WAIT_MS) return;
        this.disableGauge(tab, 'compacting'); // also after Claudian rebuilds the composer
        await sleep();
      }
      if (mark < 0) return;
      // Counting starts again with the first usage report after your next
      // message. A report before it comes from the compact itself.
      let empty = this.emptyGauge(state);
      let prompted = false;
      while (alive()) {
        if (!prompted) prompted = state.messages.slice(mark).some((m) => m && m.role === 'user');
        if (state.usage !== empty) {
          if (prompted) break;
          empty = this.emptyGauge(state);
        }
        this.disableGauge(tab, 'compacted');
        await sleep();
      }
    } finally {
      this.enableGauge(tab);
    }
  }

  // Claudian's gauge element for a tab.
  gaugeOf(tab) {
    const meter = tab && tab.ui && tab.ui.contextUsageMeter;
    if (meter && meter.container && meter.container.classList) return meter.container;
    for (const el of Object.values((tab && tab.dom) || {})) {
      if (!el || typeof el.querySelector !== 'function') continue;
      const found = el.matches && el.matches('.claudian-context-meter') ? el : el.querySelector('.claudian-context-meter');
      if (found) return found;
    }
    return null;
  }

  disableGauge(tab, phase) {
    this.gauges.set(tab, phase);
    const el = this.gaugeOf(tab);
    if (!el) return;
    el.classList.add(GAUGE_OFF);
    el.setAttribute('aria-disabled', 'true');
    const label = phase === 'compacting' ? 'Compacting…' : 'Compacted. The gauge counts again after your next message.';
    if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
  }

  enableGauge(tab) {
    if (!this.gauges.delete(tab)) return;
    const el = this.gaugeOf(tab);
    if (el) {
      el.classList.remove(GAUGE_OFF);
      el.removeAttribute('aria-disabled');
    }
    // Claudian redraws the gauge and its tooltip from the current usage.
    if (tab.state && 'usage' in tab.state) tab.state.usage = tab.state.usage;
  }

  // An empty gauge. contextTokens stays above 0: at 0 Claudian hides it.
  emptyGauge(state) {
    const usage = state.usage;
    if (!usage) return usage;
    state.usage = Object.assign({}, usage, {
      inputTokens: 0,
      cacheCreationInputTokens: 0,
      cacheReadInputTokens: 0,
      contextTokens: 1,
      percentage: 0,
    });
    return state.usage;
  }

  // ── Tab names ──────────────────────────────────────────────────

  hook(view) {
    const tm = view.tabManager;
    if (this.hookedManagers.has(tm) || typeof tm.getTabBarItems !== 'function') return;
    const original = tm.getTabBarItems;
    tm.getTabBarItems = (...args) => {
      const items = original.apply(tm, args);
      try {
        return this.decorate(view, items);
      } catch (e) {
        this.warn('decorate', e);
        return items;
      }
    };
    this.hookedManagers.add(tm);
    view.updateTabBar();
  }

  // Puts Claudian's own getTabBarItems back and redraws the tab bars.
  unhookAll() {
    for (const tm of this.hookedManagers) {
      try {
        delete tm.getTabBarItems;
      } catch {
        /* ignore */
      }
    }
    this.hookedManagers.clear();
    this.signatures = new WeakMap();
    let views = [];
    try {
      views = this.views();
    } catch {
      /* ignore */
    }
    for (const view of views) {
      try {
        view.updateTabBar();
      } catch {
        /* ignore */
      }
    }
  }

  // ── Open the note on tab switch ────────────────────────────────

  // Wraps the tab manager's switchToTab: after Claudian has switched, the new
  // tab's linked note is shown. Claudian's own method comes back when the
  // setting is turned off or the plugin unloads.
  hookSwitch(view) {
    const tm = view.tabManager;
    if (this.switchManagers.has(tm) || typeof tm.switchToTab !== 'function') return;
    const original = tm.switchToTab;
    tm.switchToTab = async (...args) => {
      const before = typeof tm.getActiveTabId === 'function' ? tm.getActiveTabId() : null;
      const result = await original.apply(tm, args);
      try {
        this.showLinkedNote(view, before);
      } catch (e) {
        this.warn('switch', e);
      }
      return result;
    };
    this.switchManagers.add(tm);
  }

  unhookSwitch() {
    for (const tm of this.switchManagers) {
      try {
        delete tm.switchToTab;
      } catch {
        /* ignore */
      }
    }
    this.switchManagers.clear();
  }

  // Only reacts to a switch you make in the chat: the tab must really change
  // and the Claudian view must be the active one, so Claudian restoring its
  // tabs on startup or switching one in the background doesn't move your notes.
  showLinkedNote(view, before) {
    if (!this.settings.openNoteOnTabSwitch || this.syncing > 0) return;
    const tm = view.tabManager;
    const after = typeof tm.getActiveTabId === 'function' ? tm.getActiveTabId() : null;
    if (!after || after === before) return;
    if (this.app.workspace.getActiveViewOfType(obsidian.ItemView) !== view) return;
    const ident = this.identities(view).find((i) => i.id === after);
    const path = this.linkedPath(view, ident);
    const file = path ? this.app.vault.getAbstractFileByPath(path) : null;
    if (file instanceof TFolder) {
      if (this.settings.folderChats) this.revealFolder(view, file).catch((e) => this.warn('reveal', e));
      return;
    }
    if (!(file instanceof TFile)) return;
    const seq = ++this.revealSeq;
    this.revealFile(view, file, seq).catch((e) => this.warn('reveal', e));
  }

  async revealFile(view, file, seq) {
    const ws = this.app.workspace;
    let existing = null;
    ws.iterateAllLeaves((leaf) => {
      if (!existing && leaf !== view.leaf && this.leafPath(leaf) === file.path) existing = leaf;
    });
    if (existing) {
      ws.setActiveLeaf(existing, { focus: false });
      return;
    }
    // Rapid switching: only the last tab's note opens.
    if (seq !== this.revealSeq) return;
    let leaf = ws.getLeaf(false);
    if (!leaf || leaf === view.leaf || (leaf.view && leaf.view.getViewType() === VIEW_TYPE)) leaf = ws.getLeaf('tab');
    await leaf.openFile(file, { active: false });
  }

  // ── Tab for the opened note ────────────────────────────────────

  // Switching to a tab already linked to the note is instant. Otherwise the
  // note has to stay active for FOLLOW_DELAY_MS, so skimming through notes
  // doesn't create a tab for each one.
  noteOpened(file) {
    window.clearTimeout(this.followTimer);
    if (!this.settings.tabsFollowNotes || this.syncing > 0) return;
    if (!(file instanceof TFile) || !FOLLOW_EXTENSIONS.has(file.extension)) return;
    const view = this.views()[0];
    if (!view) return;
    const tm = view.tabManager;
    const tabId = this.tabFor(view, file.path);
    if (tabId) {
      if (tabId !== tm.getActiveTabId()) this.guarded(() => tm.switchToTab(tabId));
      return;
    }
    this.followTimer = window.setTimeout(() => this.guarded(() => this.openTabFor(file.path)), FOLLOW_DELAY_MS);
  }

  // The id of the tab linked to a path (the active one first), or null.
  tabFor(view, path) {
    const tm = view.tabManager;
    const activeId = typeof tm.getActiveTabId === 'function' ? tm.getActiveTabId() : null;
    const matches = this.identities(view).filter((i) => this.linkedPath(view, i) === path);
    const best = matches.find((i) => i.id === activeId) || matches[0];
    return best ? best.id : null;
  }

  // Runs the action with the other direction muted, and reports any error.
  guarded(action) {
    this.syncing++;
    return Promise.resolve()
      .then(action)
      .catch((e) => this.warn('follow', e))
      .finally(() => {
        this.syncing--;
      });
  }

  // An empty chat tab links itself to whichever note is active, until its
  // first message. That would make a tab "move" to each note you open, so
  // while this setting is on, a tab keeps the note it was linked to. The two
  // methods that do the following are replaced on the linked-content class
  // itself, so it holds for every tab, including ones Claudian loads or
  // creates later. A new tab still starts linked to the active note.
  freezeDrafts(view) {
    if (this.lcPatch) return;
    const tm = view.tabManager;
    if (typeof tm.getTab !== 'function') return;
    for (const ident of this.identities(view)) {
      const tab = tm.getTab(ident.id);
      const lc = tab && tab.linkedContent;
      const proto = lc ? Object.getPrototypeOf(lc) : null;
      if (!proto || !Object.prototype.hasOwnProperty.call(proto, 'handleActiveFileChanged')) continue;
      this.lcPatch = {
        proto,
        changed: proto.handleActiveFileChanged,
        metadata: proto.handleActiveFileMetadataChanged,
      };
      const noop = () => {};
      proto.handleActiveFileChanged = noop;
      proto.handleActiveFileMetadataChanged = noop;
      return;
    }
  }

  unfreezeAll() {
    const patch = this.lcPatch;
    if (!patch) return;
    this.lcPatch = null;
    patch.proto.handleActiveFileChanged = patch.changed;
    patch.proto.handleActiveFileMetadataChanged = patch.metadata;
  }

  // quiet: for a note that is already open. The new tab doesn't take over
  // as the active one, and the note doesn't have to be the active file.
  async openTabFor(path, quiet = false) {
    const active = this.app.workspace.getActiveFile();
    if (!this.settings.tabsFollowNotes) return;
    if (!quiet && (!active || active.path !== path)) return; // you moved on
    const view = this.views()[0];
    if (!view || this.creating.has(path)) return;
    const tm = view.tabManager;
    if (this.tabFor(view, path)) return;
    if (typeof tm.canCreateTab === 'function' && !tm.canCreateTab()) return;
    if (typeof tm.createTab !== 'function') return;
    this.creating.add(path);
    try {
      // A new tab: with the latest conversation linked to the note if there
      // is one (openConversation would replace the active tab instead).
      const conv = this.latestConversation(view, path);
      const made = await tm.createTab(conv ? conv.id : null, null, { activate: !quiet });
      const tab = made && made.linkedContent ? made : typeof tm.getActiveTab === 'function' ? tm.getActiveTab() : null;
      const lc = tab && tab.linkedContent;
      if (!lc) return;
      this.freezeDrafts(view);
      const snap = typeof lc.getSnapshot === 'function' ? lc.getSnapshot() : null;
      // A new empty tab links itself to the active note; make sure it did.
      if (snap && snap.path !== path && (snap.mode === 'auto-draft' || snap.mode === 'explicit-draft') && typeof lc.selectExplicit === 'function') {
        lc.selectExplicit(path);
      }
    } finally {
      // Hold the lock a moment, until the new tab shows up in the tab list.
      window.setTimeout(() => this.creating.delete(path), 1000);
    }
  }

  // Wraps the tab manager's closeTab, which Claudian's close button, middle
  // click and menu all go through: once a tab is really closed, the Obsidian
  // tabs showing its note close too, unless another Claudian tab still uses
  // the note. Pinned Obsidian tabs stay.
  hookClose(view) {
    const tm = view.tabManager;
    if (this.closeManagers.has(tm) || typeof tm.closeTab !== 'function') return;
    const original = tm.closeTab;
    tm.closeTab = async (id, ...rest) => {
      let path = null;
      try {
        path = this.linkedPath(view, this.identities(view).find((i) => i.id === id));
      } catch (e) {
        this.warn('close', e);
      }
      const result = await original.call(tm, id, ...rest);
      try {
        if (path && this.settings.tabsFollowNotes) this.closeNoteFor(view, id, path);
      } catch (e) {
        this.warn('close', e);
      }
      return result;
    };
    this.closeManagers.add(tm);
  }

  unhookClose() {
    for (const tm of this.closeManagers) {
      try {
        delete tm.closeTab;
      } catch {
        /* ignore */
      }
    }
    this.closeManagers.clear();
  }

  // Claudian hides its tab bar below two tabs. While the tabs mirror the
  // notes, it stays visible with one, so the single tab's name shows. The
  // wide layout keeps Claudian's own rule.
  hookTabBar(view) {
    if (this.tabBarViews.has(view) || typeof view.isTabBarVisible !== 'function' || typeof view.updateTabBarVisibility !== 'function') return;
    view.isTabBarVisible = () => {
      const tm = view.tabManager;
      const wide = !!(view.layout && view.layout.isWide);
      const count = tm && typeof tm.getTabCount === 'function' ? tm.getTabCount() : 0;
      return !wide && count >= 1;
    };
    this.tabBarViews.add(view);
    view.updateTabBarVisibility();
  }

  unhookTabBar() {
    for (const view of this.tabBarViews) {
      try {
        delete view.isTabBarVisible;
        view.updateTabBarVisibility();
      } catch {
        /* ignore */
      }
    }
    this.tabBarViews.clear();
  }

  closeNoteFor(view, id, path) {
    const idents = this.identities(view);
    if (idents.some((i) => i.id === id)) return; // the tab didn't close
    if (idents.some((i) => this.linkedPath(view, i) === path)) return; // another tab still uses the note
    const leaves = [];
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf === view.leaf || this.leafPath(leaf) !== path) return;
      const st = leaf.getViewState();
      if (!st || !st.pinned) leaves.push(leaf);
    });
    for (const leaf of leaves) leaf.detach();
  }

  // The note or canvas a leaf shows. A leaf Obsidian hasn't loaded yet has no
  // view.file, so its saved state is read instead.
  leafPath(leaf) {
    try {
      const st = leaf.getViewState();
      if (!st || !FOLLOW_VIEW_TYPES.has(st.type)) return null;
      const v = leaf.view;
      if (v && v.file && v.file.path) return v.file.path;
      return st.state && typeof st.state.file === 'string' ? st.state.file : null;
    } catch {
      return null;
    }
  }

  openNotePaths() {
    const out = new Set();
    this.app.workspace.iterateAllLeaves((leaf) => {
      const path = this.leafPath(leaf);
      if (path) out.add(path);
    });
    return out;
  }

  // Runs on every check while the setting is on: closes the tabs of notes
  // that were open and no longer are, and (once Claudian's tabs have settled)
  // gives every note that is already open a tab. The first check only
  // records which notes are open, so turning the setting on never closes tabs.
  syncTabsWithNotes(view) {
    if (this.syncBusy) return;
    const open = this.openNotePaths();
    const prev = this.prevOpen;
    this.prevOpen = open;
    const now = Date.now();
    const count = this.identities(view).length;
    if (count !== this.lastTabCount) {
      this.lastTabCount = count;
      this.tabCountSince = now;
    }
    if (now - this.loadedAt < STARTUP_GRACE_MS) return;
    const settled = count > 0 && now - this.tabCountSince >= TABS_SETTLED_MS;
    const closed = prev ? [...prev].filter((p) => !open.has(p)) : [];
    const catchUp = settled && !this.caughtUp;
    const due = this.duePendingCloses(view, open);
    const empty = this.emptyTabsToClose(view, open);
    if (closed.length === 0 && !catchUp && due.length === 0 && empty.length === 0) return;
    const tm = view.tabManager;
    this.syncBusy = true;
    this.guarded(async () => {
      for (const path of closed) await this.closeTabsFor(view, path);
      for (const id of due) await this.closeTabNow(view, id);
      for (const id of empty) {
        if (this.identities(view).length <= 1) break;
        if (this.isEmptyTab(view, id)) await tm.closeTab(id);
      }
      if (catchUp) {
        this.caughtUp = true;
        for (const path of open) await this.openTabFor(path, true);
      }
    }).finally(() => {
      this.syncBusy = false;
    });
  }

  // Closes the tabs linked to a note that is no longer open. A tab that is
  // working is never cut off: it closes once its reply ends (see
  // duePendingCloses). The conversation stays in the history.
  async closeTabsFor(view, path) {
    const tm = view.tabManager;
    if (typeof tm.closeTab !== 'function') return;
    for (const ident of [...this.identities(view)]) {
      if (this.linkedPath(view, ident) !== path) continue;
      if (typeof tm.isTabWorking === 'function' && tm.isTabWorking(ident.id)) {
        this.pendingClose.set(ident.id, path);
        continue;
      }
      await this.closeTabNow(view, ident.id);
    }
  }

  // Claudian replaces the last tab with a fresh one when it closes. It
  // refuses to close a last tab that is already empty, so that one is only
  // unlinked from its note.
  async closeTabNow(view, id) {
    const tm = view.tabManager;
    const closed = await tm.closeTab(id);
    if (closed) return;
    const tab = typeof tm.getTab === 'function' ? tm.getTab(id) : null;
    const lc = tab && tab.linkedContent;
    const snap = lc && typeof lc.getSnapshot === 'function' ? lc.getSnapshot() : null;
    if (snap && snap.path && (snap.mode === 'auto-draft' || snap.mode === 'explicit-draft') && typeof lc.selectExplicit === 'function') {
      lc.selectExplicit(null);
    }
  }

  // With more than one tab, an empty tab closes by itself unless it's the one
  // you're on or its note is open in Obsidian (then it's that note's tab).
  emptyTabsToClose(view, open) {
    const tm = view.tabManager;
    const idents = this.identities(view);
    if (idents.length <= 1 || typeof tm.closeTab !== 'function') return [];
    const activeId = typeof tm.getActiveTabId === 'function' ? tm.getActiveTabId() : null;
    const out = [];
    for (const ident of idents) {
      if (ident.id === activeId || !this.isEmptyTab(view, ident.id)) continue;
      const path = this.linkedPath(view, ident);
      if (path && open.has(path)) continue;
      if (this.settings.folderChats && path && this.app.vault.getAbstractFileByPath(path) instanceof TFolder) continue; // you opened it on purpose
      out.push(ident.id);
    }
    // Keep at least one tab.
    return out.length >= idents.length ? out.slice(1) : out;
  }

  // Empty: loaded, no conversation, no messages, not working, nothing typed.
  // A tab Claudian hasn't loaded yet may hold a parked draft, so it counts as
  // not empty.
  isEmptyTab(view, id) {
    const tm = view.tabManager;
    const ident = this.identities(view).find((i) => i.id === id);
    const tab = typeof tm.getTab === 'function' ? tm.getTab(id) : null;
    if (!ident || !tab || ident.conversationId) return false;
    if (typeof tm.isTabWorking === 'function' && tm.isTabWorking(id)) return false;
    const messages = tab.state && Array.isArray(tab.state.messages) ? tab.state.messages.length : 0;
    if (messages > 0) return false;
    const input = tab.dom && tab.dom.inputEl;
    const typed = input ? (typeof input.value === 'string' ? input.value : input.textContent || '') : '';
    return typed.trim() === '';
  }

  // Tabs waiting to close whose reply has ended. A wait is dropped if the
  // tab is gone, links another note, or its note was opened again.
  duePendingCloses(view, open) {
    const tm = view.tabManager;
    const idents = new Map(this.identities(view).map((i) => [i.id, i]));
    const due = [];
    for (const [id, path] of this.pendingClose) {
      const ident = idents.get(id);
      if (!ident || open.has(path) || this.linkedPath(view, ident) !== path) {
        this.pendingClose.delete(id);
        continue;
      }
      if (typeof tm.isTabWorking === 'function' && tm.isTabWorking(id)) continue;
      this.pendingClose.delete(id);
      due.push(id);
    }
    return due;
  }

  // The most recent conversation linked to the path that isn't archived.
  latestConversation(view, path) {
    const plugin = view.plugin;
    const list = plugin && typeof plugin.getConversationList === 'function' ? plugin.getConversationList() : null;
    if (!Array.isArray(list)) return null;
    let best = null;
    for (const c of list) {
      if (!c || c.linkedContentPath !== path || c.archived || c.isArchived) continue;
      if (!best || (c.lastActivityAt || c.createdAt || 0) > (best.lastActivityAt || best.createdAt || 0)) best = c;
    }
    return best;
  }

  // Runs inside Claudian's updateTabBar(), right before the tab bar renders.
  // The name shows where Claudian shows a tab's title: on new tabs when its
  // "Show tab titles by default" setting is on (2.3.43+), or after "Show
  // title" in the tab menu. A tab set to "Show number" keeps its number.
  decorate(view, items) {
    if (!Array.isArray(items)) return items;
    const idents = new Map(this.identities(view).map((i) => [i.id, i]));
    const pathOf = (item) => this.linkedPath(view, idents.get(item.id) || { id: item.id });
    let out = items.map((item) => {
      if (!this.settings.tabNames) return item;
      const name = this.noteName(pathOf(item));
      if (!name) return item;
      return { ...item, title: name };
    });
    // Tabs follow the order of their notes in Obsidian. Tabs whose note
    // isn't open keep Claudian's order, after the others.
    if (this.settings.tabsFollowNotes) {
      const rank = new Map([...this.openNotePaths()].map((p, i) => [p, i]));
      out = out
        .map((item, i) => {
          const r = rank.get(pathOf(item));
          return { item, key: r === undefined ? rank.size + i : r, i };
        })
        .sort((a, b) => a.key - b.key || a.i - b.i)
        .map((x) => x.item);
    }
    // Folder tabs have no Obsidian tab to follow: they come first, A to Z by
    // name (then path), and the other tabs keep their order after them.
    if (this.settings.folderChats) {
      const folders = [];
      const rest = [];
      for (const item of out) {
        const path = pathOf(item);
        if (path && this.app.vault.getAbstractFileByPath(path) instanceof TFolder) folders.push({ item, path, name: this.noteName(path) || path });
        else rest.push(item);
      }
      if (folders.length > 0) {
        const cmp = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
        folders.sort((a, b) => cmp(a.name, b.name) || cmp(a.path, b.path));
        out = [...folders.map((f) => f.item), ...rest];
      }
    }
    return this.keepGroupsTogether(out);
  }

  // Claudian 2.3.62+ draws a group's name once, ahead of its tabs, and
  // expects the tabs to sit together. After the ordering above, each group's
  // tabs are gathered where its first tab landed, in their new order.
  keepGroupsTogether(items) {
    const groupOf = (item) => (item && item.group && item.group.id) || null;
    const members = new Map();
    for (const item of items) {
      const id = groupOf(item);
      if (!id) continue;
      if (!members.has(id)) members.set(id, []);
      members.get(id).push(item);
    }
    if (members.size === 0) return items;
    const out = [];
    for (const item of items) {
      const id = groupOf(item);
      if (!id) out.push(item);
      else if (members.has(id)) {
        out.push(...members.get(id));
        members.delete(id);
      }
    }
    return out;
  }

  linkedPath(view, ident) {
    if (!ident) return null;
    const tm = view.tabManager;
    const tab = typeof tm.getTab === 'function' ? tm.getTab(ident.id) : null;
    const lc = tab && tab.linkedContent;
    if (lc) {
      const snap = typeof lc.getSnapshot === 'function' ? lc.getSnapshot() : null;
      const path = snap ? snap.path : lc.path;
      if (path !== undefined) return path || null;
    }
    // Tab not loaded yet: read the conversation's saved metadata.
    const convId = ident.conversationId;
    const plugin = view.plugin;
    if (!convId || !plugin || typeof plugin.getConversationSync !== 'function') return null;
    const conv = plugin.getConversationSync(convId);
    return (conv && conv.linkedContentPath) || null;
  }

  noteName(path) {
    if (!path || typeof path !== 'string') return null;
    const file = this.app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) return file.basename;
    if (file && file.name) return file.name;
    const last = path.split('/').pop() || '';
    return last.replace(/\.md$/i, '') || null;
  }

  // A manual rename belongs to the conversation that was open when you
  // made it. When the tab moves to another conversation, it's cleared.
  syncLabels(view) {
    const tm = view.tabManager;
    if (typeof tm.setTabLabel !== 'function') return;
    const now = Date.now();
    let dirty = false;
    for (const ident of this.identities(view)) {
      const label = ident.label || null;
      const conv = ident.conversationId || null;
      const rec = this.labelOwners[ident.id];
      if (!label) {
        if (rec) {
          delete this.labelOwners[ident.id];
          dirty = true;
        }
        continue;
      }
      if (!rec || rec.label !== label) {
        this.labelOwners[ident.id] = { label, conv, at: now };
        dirty = true;
        continue;
      }
      if (rec.conv === conv) {
        if (rec.nullSince) {
          delete rec.nullSince;
          dirty = true;
        }
        continue;
      }
      if (rec.conv === null && conv !== null && convCreatedAt(conv) >= rec.at - 60000) {
        // The draft you renamed was just saved as a conversation: same chat.
        rec.conv = conv;
        dirty = true;
        continue;
      }
      if (conv === null) {
        // New draft in the tab. Wait one poll in case it's a transient state.
        if (!rec.nullSince) {
          rec.nullSince = now;
          dirty = true;
          continue;
        }
        if (now - rec.nullSince < POLL_MS) continue;
      }
      if (typeof tm.isTabLive === 'function' && !tm.isTabLive(ident.id)) continue;
      delete this.labelOwners[ident.id];
      dirty = true;
      tm.setTabLabel(ident.id, null);
    }
    if (dirty) this.saveSoon();
  }

  prune(tabIds) {
    let dirty = false;
    for (const id of Object.keys(this.labelOwners)) {
      if (!tabIds.has(id)) {
        delete this.labelOwners[id];
        dirty = true;
      }
    }
    if (dirty) this.saveSoon();
  }

  // ── Tables, task notifications and blocks that open by default ─

  sweep(node) {
    if (!node || node.nodeType !== 1) return;
    try {
      if (node.matches(SWEEP_SEL)) this.handle(node);
      for (const el of node.querySelectorAll(SWEEP_SEL)) this.handle(el);
    } catch (e) {
      this.warn('sweep', e);
    }
  }

  handle(el) {
    if (el.tagName === 'TABLE') this.wrapTable(el);
    else if (el.matches(NOTIF_SEL)) this.openNotification(el);
    else if (el.classList.contains(NOTIF_CLASS)) this.markNotification(el);
    else this.autoOpen(el);
  }

  wrapTable(table) {
    const parent = table.parentElement;
    if (!parent || parent.classList.contains(TABLE_WRAP)) return;
    const wrap = table.ownerDocument.createElement('div');
    wrap.className = TABLE_WRAP;
    parent.insertBefore(wrap, table);
    wrap.appendChild(table);
  }

  // Marks what styles.css would otherwise find with the CSS has() selector,
  // which Obsidian's review flags as slow: the notification's text while
  // it's still raw, and every element between the notification and its
  // reply, with the "Worked for…" groups among them. Runs again when
  // Claudian moves the notification into a group.
  markNotification(wrapper) {
    for (const body of wrapper.querySelectorAll(`:scope > .${WORK_HISTORY_CLASS} > div`)) {
      if (!body.firstElementChild) body.classList.add(RAW_TEXT);
    }
    const stop = wrapper.ownerDocument.body;
    for (let el = wrapper.parentElement; el && el !== stop; el = el.parentElement) {
      if (el.classList.contains(ASSISTANT_CLASS)) break;
      el.classList.add(NOTIF_PATH);
      if (el.classList.contains(WORK_HISTORY_CLASS)) el.classList.add(HOLDS_NOTIF);
    }
  }

  // Claudian renders the notification text on the header's first click.
  openNotification(button) {
    if (this.openedButtons.has(button)) return;
    this.openedButtons.add(button);
    this.click(button);
  }

  // Opens a closed block once, if its type is on and it's in the newest reply.
  // A block you close yourself stays closed.
  autoOpen(header) {
    if (this.openedBlocks.has(header)) return;
    const type = OPEN_TYPES.find((t) => header.matches(t.sel));
    if (!type || !this.settings[type.key] || !this.isLatestReply(header)) return;
    this.openedBlocks.add(header);
    this.autoOpened.set(header, type.key);
    this.click(header);
  }

  // Closes blocks the plugin opened, when shouldClose(typeKey, header) says so.
  closeAutoOpened(shouldClose) {
    for (const [header, key] of this.autoOpened) {
      if (!header.isConnected) {
        this.autoOpened.delete(header);
        continue;
      }
      if (!shouldClose(key, header)) continue;
      this.autoOpened.delete(header);
      // Turning a type off forgets the block, so turning it on can open it again.
      if (!this.settings[key]) this.openedBlocks.delete(header);
      if (header.getAttribute('aria-expanded') === 'true') this.click(header);
    }
  }

  // True when el sits in the last assistant reply of its chat.
  isLatestReply(el) {
    const reply = el.closest(`.${ASSISTANT_CLASS}`);
    const list = reply && reply.parentElement;
    if (!list) return false;
    let last = list.lastElementChild;
    while (last && !last.classList.contains(ASSISTANT_CLASS)) last = last.previousElementSibling;
    return last === reply;
  }

  // A click on the element itself, without bubbling, so nothing else reacts.
  click(el) {
    const win = el.ownerDocument.defaultView || window;
    el.dispatchEvent(new win.MouseEvent('click', { bubbles: false, cancelable: true }));
  }

  // ── Storage and logging ───────────────────────────────────────

  saveSoon() {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flush(), 1000);
  }

  flush() {
    this.saveTimer = null;
    this.persist().catch((e) => this.warn('save', e));
  }

  persist() {
    return this.saveData({
      settings: this.settings,
      labelOwners: this.labelOwners,
    });
  }

  warn(where, error) {
    if (this.warned.has(where)) return;
    this.warned.add(where);
    console.warn(`[claudian-minimal] ${where}:`, error);
  }
};

class ConfirmModal extends Modal {
  constructor(app, opts) {
    super(app);
    this.opts = opts;
  }

  onOpen() {
    const { title, body, confirm, onConfirm } = this.opts;
    this.setTitle(title);
    this.contentEl.createEl('p', { text: body });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()))
      .addButton((b) =>
        b
          .setButtonText(confirm)
          .setWarning()
          .onClick(() => {
            this.close();
            onConfirm();
          })
      );
  }

  onClose() {
    this.contentEl.empty();
  }
}

const convCreatedAt = (id) => {
  const m = /^conv-(\d+)-/.exec(id || '');
  return m ? Number(m[1]) : 0;
};
