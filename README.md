# AgentFlesh

Looks for the Claude desktop app's **Code tab**. Pick a look, or design your own in an editor while the real conversation beside it changes as you go.

**New here? Start with the [picture guide](GUIDE.md).** No terminal needed.

![The backdrop through a turn, then each look](docs/agentflesh.gif)

AgentFlesh is a mod for Claude Code. It uses the app's own theme support, so your conversation stays real text: you can still select, copy and search it, and screen readers work as before. On top of the theme it adds three things:

- **A live editor.** Change a colour, a frame or a font and every session using that look updates within a second. It checks your colours the way the app does, and warns you before you save a look the app would refuse to paint.
- **A backdrop that follows the session.** The page stays plain while Claude works. A faint line shows when it's your turn, and a soft glow breathes up from the bottom of the window while a permission prompt or question is waiting on you.
- **Optional extras the theme can't draw.** Edits as small diff cards, shell output as terminal cards, one-line tool rows, and your own words for the "Working…" spinner. Each is off until you turn it on.

## The looks

![Lightbox, Graphite, Signal, Paper and Terminal](docs/looks.png)

| Look | Idea |
|---|---|
| **Lightbox** | A dark lightbox: quiet ink, a periwinkle accent, your messages framed with faint crop marks. Session backdrop on. |
| **Graphite** | Pencil greys in light and dark, one copper accent. No boxes: your messages stand apart by weight and an underline. |
| **Signal** | Near-black and hushed, with one signal orange kept for the moments that need you. Session backdrop on. |
| **Paper** | Warm paper by day, lamp-lit paper by night. Serif text; your messages are notes with a folded corner and a slight tilt. |
| **Terminal** | Phosphor green on near-black, mono everywhere, square boxes, kept readable. |

## Install

You need the **Claude desktop app** with Claude Code **2.1.329 or later** in its Code tab (check with `/status`). On older versions you get a look's colours only. The editor also needs **python3**, which macOS provides with Xcode's Command Line Tools.

In a terminal session of Claude Code:

```
/plugin install agentflesh --marketplace studiotherefore/agentflesh
```

Answer `y` to add the marketplace, then choose the user scope.

From a shell:

```bash
claude plugin install agentflesh --marketplace studiotherefore/agentflesh
```

In the desktop app, where `/plugin` doesn't run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `studiotherefore/agentflesh`, then **Add plugin**.

Start a new Code-tab session. It opens in **Lightbox**.

## Use

| | |
|---|---|
| `/agentflesh` | Opens the editor in the browser pane on the right |
| `/agentflesh off` | Turns AgentFlesh off for this session only |
| `/agentflesh on` | Turns it back on |
| `/agentflesh status` | Says which look this session shows |

**In the editor:**
- Pick a look along the top, then press **Use everywhere** to make every session show it.
- The tabs change everything a look holds:
  - **Colours:** modes, greys, accents.
  - **Type:** body text and headings.
  - **Messages:** your messages and Claude's replies, with frames, shadows, tilt and variants.
  - **Tool rows.**
  - **Parts:** the optional extras.
  - **Look:** name, backdrop, and the raw JSON.
- With **Live** on, each change saves at once and open sessions follow.
- **New look from this one** copies the look you're on.
- Built-in looks can't be deleted. If you edit one, **Reset to original** throws your edits away.

**Where things live:**
- The built-in looks ship with the mod.
- Your own looks, your edits and your choices are kept in `~/.claude/agentflesh/`, so updates never touch them. Set `AGENTFLESH_DATA` to keep them elsewhere.
- The editor runs on `localhost:8140` and writes only inside that folder.

## Undo

- **One session:** `/agentflesh off`.
- **Everywhere:** uninstall or disable the plugin, then start a new session.
- **If any colours stay:** open **Settings** in the Code tab, search for `code appearance`, and choose **Remove colors**.

## Limits

These come from the app:
- **Fonts:** looks choose among generic families (sans, serif, mono, code, cursive), not specific fonts.
- **Kept in the app's own look:** code blocks, permission prompts, questions and the message box.
- **Accessibility settings win:** with higher contrast or an accessibility font, the app shows plain messages.
- **Contrast:** any part whose text would fall under 3:1 contrast is drawn in the app's own colours.
- **Desktop only:** the terminal, the VS Code extension and the mobile app show no look. The mobile app can show the backdrop.
- **One theme per session:** another mod that sets a theme replaces AgentFlesh's for that session.

## Make a look by hand

A look is one JSON file. Put yours in `~/.claude/agentflesh/looks/<id>.json`, and copy one from `looks/` to start. It holds:

- **`colors`:** what the app's colour helper takes. That's grey anchors (`surface-0` to `surface-3`, `text-primary`, `text-secondary`, `text-muted`) for `dark` and/or `light`, plus five `roles` (`accent`, `danger`, `success`, `warning`, `pro`). Add `"only": "dark"` for a dark-only look.
- **`style`:** the app's theme style for `Text`, `Heading`, `UserMessage`, `AssistantMessage` and `ToolUse`.
- **`session`:** `{ "backdrop": true, "strength": 1 }` for the session backdrop.
- **`parts`:** `{ "editCards", "shellCards", "quietRows", "spinnerWords" }`, plus `words` for the spinner.

To check looks before you use them:

```bash
node scripts/check-look.mjs looks/*.json
```

## Licence

MIT. See [LICENSE](LICENSE).
