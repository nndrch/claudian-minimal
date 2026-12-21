# Compatibility with Claudian

Claudian - Minimal works with Claudian's internal structure, which can change in any Claudian release. This log records each Claudian version checked against the plugin, newest first.

- **Reviewed:** Claudian's source was compared with the previous reviewed version, looking for every class and internal this plugin uses.
- **Tested:** the plugin was also checked by hand in Obsidian.

If something broke and isn't listed here, please [open an issue](https://github.com/nndrch/claudian-minimal/issues) with your Claudian version.

## Obsidian scorecard

From the [plugin page](https://community.obsidian.md/plugins/claudian-minimal), checked 2026-11-26, release 1.2.0.

- **Health: Excellent.** Missing a contributing guide.
- **Review: Passed,** no issues. No new or resolved findings since 2026-11-02 (release 1.0.1).
- Build verified against source. The release assets have verified GitHub artifact attestations. No suspicious network patterns, vulnerable dependencies or obfuscation. Malware scan not available.

## Claudian 2.3.49–2.3.62 · reviewed 2026-12-21 · ⚠️ Fixed

Reviewed against 1.3.0 ([PR #15](https://github.com/nndrch/claudian-minimal/pull/15)). The tab manager, tab bar and `linkedContent` internals the plugin calls still exist with the same shape. In a running Claudian 2.3.62, the Minimal tab style showed correctly on a working current tab; tab groups and *Close other tabs* with groups weren't checked live.

- **Fixed:** 2.3.62 shows tab states itself ([#2464](https://github.com/YishenTu/claudian/pull/2464)): an underline on the current tab, a gray arc circling a working tab (`::before`, absolutely placed and masked to a ring) and corner marks for needs-you, done and failed (`::before` too). The plugin's colored dots also used `::before`, so the two merged: the dot moved to the corner and became a small ring over the tab's name. The current tab can now carry a state class as well, so the plugin's state rule overrode its current-tab fill. The plugin's tab style is now a setting, *Minimal tab style* (on by default): its dot takes over `::before`, undoing Claudian's position, mask and animation, and Claudian's underline is removed; the current tab, which can now carry a state, keeps its accent fill and gets the dot too. Off, Claudian's marks show, with the underline in the accent and no border on the current tab.
- **Fixed:** 2.3.62 adds named, foldable tab groups ([#2466](https://github.com/YishenTu/claudian/pull/2466)). Claudian draws a group's name once, ahead of its tabs, so the plugin's ordering could split a group and draw its name twice. Each group's tabs are now gathered where its first tab lands ([main.js:1762](main.js#L1762)). `onTabMove` gained a `group` argument; while the plugin orders the tabs, moves that change a tab's group (*Move to group*, *Leave group*) go through and the rest stay blocked ([main.js:883](main.js#L883)). Group names are `.claudian-tab-badge` too, so dragging a group stays off as well.
- **Fixed:** with groups, the tab bar holds group names besides tabs, and a folded group hides its tabs, so *Close other tabs* could match the clicked badge to the wrong tab and close it. It also showed on a group's menu. The plugin now finds the tab through the tab bar's `badgeEls` map and skips group names ([main.js:819](main.js#L819)).
- **Retired:** the plugin expanded each tab's title once, so the note's name showed instead of a number. Claudian's *Show tab titles by default* ([#2219](https://github.com/YishenTu/claudian/pull/2219), 2.3.43, on by default) does that for new tabs. The plugin's `autoExpandedTabs` state is gone.
- **Retired:** *Chat text size*. Claudian's *Chat font size* ([#2224](https://github.com/YishenTu/claudian/pull/2224), 2.3.43) sets it, relative to the note text. *Code* and *Thinking and timing* text sizes stay, scaled by it.
- **Retired:** *Subagent sections* (open by default) and the *Subagent result* height limit. 2.3.50 moved subagents into the background-task panel, behind the *Agents* pill ([#2318](https://github.com/YishenTu/claudian/pull/2318)); `.claudian-subagent-*` no longer exists.
- **Retired:** the accent on `.claudian-toggle-switch`. 2.3.56 moved the speed toggle into the model picker ([#2406](https://github.com/YishenTu/claudian/pull/2406)), and the class is gone.
- **Retired:** removing *Move left* / *Move right* from the tab menu. 2.3.62 shortened the menu ([#2472](https://github.com/YishenTu/claudian/pull/2472)) and they're gone.
- **Fine:** closes the plugin makes (a note closed, *Close other tabs*, empty tabs) call `tabManager.closeTab` directly, so they don't get Claudian's new *Undo* control ([#2304](https://github.com/YishenTu/claudian/pull/2304)); closes you make still do.
- **Fine:** the compact tab bar still hides below two tabs (`isTabBarVisible`), tables still have no scroll wrapper, and task notifications still render their Markdown on first open, so those parts of the plugin stay.

## Claudian 2.3.43–2.3.48 · reviewed 2026-11-26 · ⚠️ Fixed

Reviewed against 1.3.0 ([PR #15](https://github.com/nndrch/claudian-minimal/pull/15)), which carries the gauge reset after a compact. Every class and internal still exists with the same shape; the internals were also checked in a running Claudian 2.3.48 on Obsidian 1.15.1, the latest release. Issue: [#14](https://github.com/nndrch/claudian-minimal/issues/14)

- **Fixed:** 2.3.43 adds a *Chat font size* setting ([#2224](https://github.com/YishenTu/claudian/pull/2224), [ChatFontScale.ts](https://github.com/YishenTu/claudian/blob/2.3.48/src/features/chat/view/ChatFontScale.ts)), a `--claudian-font-scale` on the body that multiplies into `--claudian-font-px`. The plugin's text sizes outranked it, so the setting only resized some parts: at 150%, the composer and the timestamps grew, while the messages and the tool, thinking and work headers stayed at 14px. The plugin's three text sizes are now multiplied by `--claudian-font-scale` ([styles.css:71](styles.css#L71)); at 150%, everything measured grew by half.
- **Fixed, broken since 1.2.0:** *Open in Claudian* failed when no chat view was open, and, going by the code, when the view hadn't loaded yet (Obsidian defers hidden tabs). `claudianView()` called `activateView()` on the Claudian plugin, which has none in 2.3.42 or 2.3.48: it lives on `plugin.views` ([ClaudianViews.ts](https://github.com/YishenTu/claudian/blob/2.3.48/src/composition/ClaudianViews.ts#L137)). With a view open, the plugin fell back to `revealLeaf`, which works, so the 2.3.42 check below only covered that path. The plugin now opens the view with `plugin.views.activateView()`, else Claudian's *Toggle chat view* command, `realclaudian:open-view` ([main.js:1042](main.js#L1042)).
- **Fixed, since 2.3.42 or earlier:** the response timing (`.claudian-response-throughput`) sits in the message toolbar, where Claudian's `.claudian-message-actions .claudian-response-throughput` (13px) outranked the plugin's rule, so *Thinking and timing text size* no longer reached it. A longer selector fixes it ([styles.css:205](styles.css#L205)).
- **Fine:** `/compact` still yields only a `context_compacted` block, with no usage after it, so the gauge reset is still needed. 2.3.48 drops custom context limits: the gauge needs a context window the provider reported, and the reset keeps it.
- **Fine:** new tabs show their title by default (`showTabTitlesByDefault`, [#2219](https://github.com/YishenTu/claudian/pull/2219)) through the new `tabBar.expandTitles`, which adds to `expandedTitleTabIds` like the plugin does. Tabs without a note now show their title too, which that Claudian setting controls.
- **Fine:** a Stop hook can split a reply into several *Worked for…* groups ([#2233](https://github.com/YishenTu/claudian/pull/2233)). The group and task notification markup is unchanged, and the plugin's rules apply per group.
- **New UI:** message timestamps are always shown, and their setting is gone (`.claudian-message-timestamp`, [#2220](https://github.com/YishenTu/claudian/pull/2220)). Not styled by the plugin.
- **New UI:** Stop hook feedback (`.claudian-stop-hook`) and the permission picker (`.claudian-ask-question-inline--picker`, [#2262](https://github.com/YishenTu/claudian/pull/2262)) use theme colors. The plugin's option wrapping also applies to the picker rows.
- **New API:** 2.3.43 and 2.3.48 add a public plugin API (`listSessions`, `openSession`, `send`, `read` and more, [ClaudianAPI.ts](https://github.com/YishenTu/claudian/blob/2.3.48/src/features/chat/session-messaging/ClaudianAPI.ts)) that could replace some internals later.
- **New class used:** `.claudian-nav-sidebar`, for the new *Hide the message navigation buttons* setting ([#13](https://github.com/nndrch/claudian-minimal/issues/13)). It's in 2.3.42 and 2.3.48, which shows it with `.visible` and never sets `display` ([nav-sidebar.css](https://github.com/YishenTu/claudian/blob/2.3.48/src/style/components/nav-sidebar.css)).
- **Obsidian 1.15.1:** `Menu.prototype.showAtMouseEvent`, the file explorer's `revealInFolder` and `fileItems`, and `viewRegistry.isExtensionRegistered` are still there. Nothing the plugin uses changed in the public API since 1.13.

## Claudian 2.3.39–2.3.42 · tested 2026-11-11 · ⚠️ Fixed

Reviewed against 1.2.0 ([PR #11](https://github.com/nndrch/claudian-minimal/pull/11)). Every class and internal still exists with the same shape, and *Open in Claudian*, the tab order and the turned-off tab moves were checked in a running Claudian 2.3.42.

- **Fine:** the tab manager, tab bar and `linkedContent` internals are unchanged; 2.3.42 moved `linkedContent`'s mode into a state object, but `getSnapshot().mode`, `selectExplicit` and the two active-file handlers keep their behavior. `plugin.activateView(leaf)` gained an optional second argument.
- **Fine:** Claudian's own *Add to Claudian* still covers files only, so folders get one item.
- **Fixed:** 2.3.42 lets you reorder tabs by dragging them or from the tab menu ([#2205](https://github.com/YishenTu/claudian/pull/2205)). The plugin orders the tab bar itself (notes in Obsidian's order, folders first), which would undo a move on the next redraw. While it orders the tabs, dragging and *Move left* / *Move right* are turned off (a capture `pointerdown` listener, a wrapped `tabBar.callbacks.onTabMove`, and the menu items removed by their icons).
- **New internals for Open in Claudian:** `tabManager.createTab`, `tabManager.switchToTab`, `linkedContent.selectExplicit`, `plugin.activateView(leaf)`, and Obsidian's internal `revealInFolder` and `fileItems` on the file explorer view and `viewRegistry.isExtensionRegistered`. Checked in running Claudian 2.3.38 and 2.3.42.

## Claudian 2.3.36–2.3.38 · reviewed 2026-11-02 · 🆕 New UI

Reviewed against `main` after [PR #8](https://github.com/nndrch/claudian-minimal/pull/8), which added the tab sync, *Close other tabs* and compact-from-the-gauge features and the Claudian internals they use. Every class and internal still exists with the same shape; the internals were also checked in a running Claudian 2.3.38.

- **Fine:** `tab.state.isStreaming`, `inputController.sendMessage` and `/compact` parsing ([compactCommand.ts](https://github.com/YishenTu/claudian/blob/2.3.38/src/core/commands/compactCommand.ts)) are unchanged. 2.3.38 hides Claude's built-in commands in the slash menu, but the plugin sends `/compact` without the menu.
- **Fine:** 2.3.38 rebuilds the composer when a chat moves to a pop-out window; the plugin reads `tab.dom.inputEl` fresh on each use.
- **New UI:** slash-command match highlight (`.claudian-composer-dropdown-match`, [composer-dropdown.css](https://github.com/YishenTu/claudian/blob/2.3.38/src/style/components/composer-dropdown.css)) uses `--text-accent`, so it ignores a custom accent color. Now styled in [styles.css](styles.css) to follow the accent setting.
- **New UI:** active item in the wide-layout session sidebar (`.claudian-session-sidebar .claudian-history-item.active`) now follows the theme's navigation background. Matches Obsidian; nothing to change.

## Claudian 2.3.35 · tested 2026-10-28 · ✅ Fine

Starting point for this log. Every class and internal the plugin uses exists in Claudian 2.3.35, except these legacy selectors, kept on purpose for older Claudian versions: `claudian-baked-duration`, `claudian-logo` and `claudian-thinking-label-text`.
