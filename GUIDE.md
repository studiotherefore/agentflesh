# Getting started with AgentFlesh

A short, picture-first guide. You don't need a terminal: everything here works in the Claude desktop app. Terminal steps are given too, for those who prefer them.

## What you get

AgentFlesh changes how conversations look in the **Code** tab of the Claude desktop app. Pick one of five looks, or make your own in an editor that changes the real conversation as you go.

![The five looks](docs/looks.png)

## 1. Check your app

AgentFlesh needs the **Claude desktop app** on a Mac, and Claude Code **2.1.329 or later** in its **Code** tab.

To check, type `/status` in a Code-tab conversation. If yours is older, update the app first. Older versions show a look's colours, but not its message styles.

## 2. Install it

### In the desktop app (no terminal)

![Click + by the prompt box, choose Plugins, add the marketplace, then add the plugin](docs/guide/install-app.svg)

1. In a **Code** tab conversation, click **+** next to the box where you type.
2. Choose **Plugins**.
3. Choose **Add marketplace** and type `studiotherefore/agentflesh`.
4. Find **agentflesh** in the list and choose **Add plugin**.

### In a terminal

In a Claude Code session:

```
/plugin install agentflesh --marketplace studiotherefore/agentflesh
```

Type `y` to add the marketplace, then press Enter to install it for your user.

Or from a shell:

```bash
claude plugin install agentflesh --marketplace studiotherefore/agentflesh
```

## 3. Start a new conversation

Start a **new** Code-tab conversation. Conversations that were already open don't change.

It opens in **Lightbox**: dark, quiet, with your messages framed by faint crop marks.

## 4. Open the editor

Type `/agentflesh` and send it. The editor opens in the browser pane on the right of the app.

![The editor](docs/editor.png)

- **Pick a look** along the top. Press **Use everywhere** to make every conversation show it.
- **Change it** with the tabs: Colours, Type, Messages, Tool rows, Parts and Look. With **Live** on (top right), your conversation changes within a second as you edit.
- **Make your own:** choose **New look from this one**. Your looks are kept safe from updates.
- **Paints** in green means the app will draw your look. If it turns red, the editor explains why and doesn't save until it's fixed.

The first time, your Mac may ask to install Apple's **developer tools**, because the editor needs them. Choose **Install**, wait for it to finish, then send `/agentflesh` again.

## 5. Notice the backdrop

Lightbox and Signal light the bottom edge of the window only when something needs you:

![The backdrop: nothing while Claude works, a faint line on your turn, a glow while waiting on you, a red line after an error](docs/guide/backdrop.png)

You can turn this off for a look in the editor's **Look** tab.

## 6. Extras (optional)

In the editor's **Parts** tab you can turn on:
- **Edit cards:** each file change as a small coloured diff.
- **Shell cards:** command output as a compact terminal card.
- **Quiet rows:** each tool step on one line.
- **Spinner words:** your own words in place of "Working…".

Each is off until you turn it on.

## Turning it off

| To… | Do this |
|---|---|
| Turn it off in one conversation | Send `/agentflesh off` (and `/agentflesh on` to bring it back) |
| Turn it off everywhere | Disable or remove **agentflesh** under **+** → **Plugins**, then start a new conversation |
| Clear any colours left behind | **Settings** → search `code appearance` → **Remove colors** |

## If something doesn't look right

- **Nothing changed:** start a new conversation. Looks are set when a conversation starts.
- **Only colours changed:** your app is older than 2.1.329. Update it.
- **The look disappeared:** another plugin that changes the app's look may be on. Only one can apply per conversation.
- **Plain messages:** if your Mac or the app uses higher contrast or an accessibility font, the app shows plain messages on purpose.
- **The editor didn't open:** see the developer-tools note in step 4.
