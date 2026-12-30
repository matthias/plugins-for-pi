# Plugin Directory

Find, check and install plugins from [plugins-for-pi.directory](https://plugins-for-pi.directory) without leaving Pi.

![The Plugin Directory in Pi: a search field, categories, featured plugins and topics](picture.png)

## Install

In Pi Roam, open **Plugins**, choose **Add plugin** and paste:

```
git:github.com/matthias/plugins-for-pi
```

Or copy this into a chat in Pi:

> Look up this Pi Roam plugin: git:github.com/matthias/plugins-for-pi
> Tell me what it does and what it can reach. Install it only after I say yes.

## What it does

- **Search by what you want to do**, with suggestions while you type (“@” finds authors), or browse by category, by topic, by new and by stars.
- **See the basic checks first:** what a program found in the code, and what the plugin can reach.
- **Install through Pi:** Pi looks the plugin up, shows what is in it, and installs it when you press Install. Plugins that sit in a folder of a larger repository are downloaded at the commit the directory checked.
- **Fly through the map:** every plugin with a picture, grouped by category. Choose one, open its details and install it.
- **Agents can search too:** ask in a chat for “a plugin that reviews pull requests”. The two tools only read. Switch them off under Settings, Plugin Directory.

Only owners of a Pi see the app. Open it from Home, with “Find plugins” in Pi’s Settings (below Plugins), with the search at the top of the Plugins page, or with ⌘K and “Open Plugin Directory”.

## What it sends

Your Pi’s server asks plugins-for-pi.directory for searches, suggestions while you type, plugins and pictures. Searches aren’t stored. The map is a page of the site: when you open it, your browser loads it from there directly.

Counting installs is off. If you say yes, each install and removal in the app sends the plugin’s id, its version, and which of the two it was. The site adds that to a daily total. It gets no name and no number for you or your Pi. Plugins you open count as opened, also as a daily total: see the [privacy page](https://plugins-for-pi.directory/privacy). You can stop it at the bottom of the app.

## Needs

Pi Roam 1.12 or newer and git. Some plugins need npm as well.

An independent project, not made by Earendil, the makers of Pi.
