# OliExpress Direct

[![Validate extension](https://github.com/DustySnowfish/oliexpress-direct/actions/workflows/ci.yml/badge.svg)](https://github.com/DustySnowfish/oliexpress-direct/actions/workflows/ci.yml)

OliExpress Direct is a Manifest V3 extension that makes AliExpress calmer and
more useful. It removes common popups and app nags, then adds named shortlists,
running totals, seller comparisons, and optional share links.

Current public preview: **[v0.3.1](https://github.com/DustySnowfish/oliexpress-direct/releases/tag/v0.3.1)**

> This is an independent community project. It is not affiliated with,
> endorsed by, or sponsored by AliExpress or Alibaba Group.

## Install in Chrome, Edge, or Brave

Until a Chrome Web Store listing is available, install the release as an
unpacked extension:

1. Open the **[Releases](https://github.com/DustySnowfish/oliexpress-direct/releases/latest)** page and download
   `oliexpress-direct-v0.3.1.zip` from the latest release.
2. Unzip it somewhere permanent. The extracted folder is named
   `oliexpress-direct` and contains `manifest.json`.
3. Open `chrome://extensions` in Chrome. In Edge, use `edge://extensions`; in
   Brave, use `brave://extensions`.
4. Enable **Developer mode**.
5. Choose **Load unpacked** and select the extracted `oliexpress-direct` folder.
6. Pin the **OliExpress Direct** icon from the browser's extensions menu.

If you cloned the repository instead, select the repository root in step 5.
Updating from an earlier unpacked version keeps the lists stored under the same
extension ID when the browser preserves that ID.

## Quick test

After installation:

1. Open an AliExpress search page. Common promotional overlays should be
   dismissed and real product cards should show **+ OE** when hovered.
2. Open a product page and press **+ Add to OliExpress**.
3. Enter a price in the side panel and confirm the running total changes.
4. Open the toolbar popup and switch between System, Light, and Dark themes.
5. Create a second list and confirm both lists remain after reloading the tab.

Please report the browser name/version, page type, expected result, and actual
result in a [GitHub issue](https://github.com/DustySnowfish/oliexpress-direct/issues/new/choose).
Avoid including private list contents in screenshots.

## What it does

- **Clean mode:** removes known AliExpress popups, overlays, splash screens, and
  app-install nags.
- **Zap tool:** lets you hide remaining page elements and remembers those
  choices per AliExpress domain.
- **Named lists:** keeps separate shortlists with colours, quantities, and
  running totals.
- **Seller comparison:** groups multiple listings for the same part and counts
  only the selected listing in the total.
- **Three sharing options:** a public paste link, a local HTML file, or a copied
  email-ready list.
- **System, light, and dark themes.**

Prices are entered manually. AliExpress changes its page markup frequently and
often renders price characters in ways that make automatic extraction
unreliable; the extension prefers a blank value to a confidently wrong one.

## Privacy and permissions

Lists, settings, and zapped selectors are stored locally with
`chrome.storage.local`. The extension has no analytics, ads, account system, or
background data sync.

| Access | Why it is needed |
| --- | --- |
| `storage` | Save lists, settings, and zapped selectors locally. |
| `activeTab` | Let the toolbar popup act on the AliExpress tab the user opened. |
| `clipboardWrite` | Copy an explicitly requested share link or email list. |
| AliExpress host access | Run the declutter and shortlist tools on supported AliExpress domains. |
| `paste.rs` and `dpaste.org` host access | Create a public paste only after the user presses **Create public share link**. |

The public-link option sends the active list's text—including its item titles,
prices, notes, and product URLs—to `paste.rs`, falling back to `dpaste.org`.
Anyone with the resulting URL can read it. The HTML and email options stay on
the device. See [PRIVACY.md](PRIVACY.md) for the full plain-language policy.

## Use

- Add a product from the in-page button, floating **OE** panel, or a hovered
  search card.
- Click a price field, enter a value, and press Enter. A default currency can be
  set in the toolbar popup.
- Press **✱** on an item, visit another seller's listing, and add that page as a
  comparison option. Select the listing that should count toward the total.
- Use the chips at the top of the panel to switch lists. The **＋** chip creates
  another list.
- Open **Share** to create a public link, save a standalone HTML page, or copy a
  text list.

## Development

The extension intentionally has no runtime dependencies or compilation step.
Node.js 20 or newer and the system `zip` command are only used for validation
and packaging.

```bash
npm test
npm run package
```

The packaged extension is written to
`dist/oliexpress-direct-v0.3.1.zip`. Every push and pull request runs the same
validation in GitHub Actions. Pushing a tag matching the manifest version—for
example `v0.3.1`—creates a GitHub Release with the installable zip attached.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the browser test checklist and change
guidelines.

## Project layout

```text
manifest.json        Manifest V3 definition
background.js        public-paste service worker
src/common.js        storage, totals, and sharing helpers
src/declutter.js     clean mode and zap picker
src/wishlist.js      in-page shortlist panel
src/*.css            in-page styles
popup.*              toolbar popup
icons/               extension icons
scripts/             validation and release packaging
test/                dependency-free unit tests
```

## Roadmap

Possible next steps include per-item notes and budgets in the panel, a bought
toggle, CSV export, price reminders, and a Chrome Web Store listing.

## License

OliExpress Direct is available under the [MIT License](LICENSE).
