# Contributing

Thanks for helping make OliExpress Direct more reliable. AliExpress varies its
markup by country, account, experiment, and page type, so focused reports are
especially valuable.

## Report a problem

Open a GitHub issue and include:

- browser name and exact version;
- extension version from the extensions page;
- AliExpress domain and page type (search, product, cart, or other);
- clear reproduction steps, expected behavior, and actual behavior; and
- console errors, if any.

Remove personal information, order details, and private shortlist contents from
URLs, logs, and screenshots.

## Develop locally

1. Clone the repository.
2. Run `npm test`.
3. Open the browser's extensions page, enable Developer mode, and choose **Load
   unpacked** with the repository root.
4. After changing a manifest, service worker, or content script, press the
   extension's reload button and refresh the AliExpress tab.

There is no generated runtime code and no dependency installation step.

## Browser test checklist

- The extension loads without manifest or service-worker errors.
- The popup opens both on and away from an AliExpress tab.
- Clean mode can be switched off and back on.
- Search-card quick add and product-page add each work.
- A typed price, quantity, and list survive a page reload.
- Comparison selection changes the running total.
- System, light, and dark themes remain readable.
- HTML and email sharing stay local.
- Public sharing clearly warns the user before uploading list text.

## Pull requests

Keep changes small and explain the user-visible reason for them. Run `npm test`
and complete the relevant browser checks before opening a pull request. Do not
add remote scripts, trackers, broad host permissions, or a runtime dependency
without explaining why the feature cannot be implemented more narrowly.
