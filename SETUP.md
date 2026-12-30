# Setup

## 1. Create the app in Shopify

1. Open dev.shopify.com with the store's login. Go to **Apps → Create app → Start from Dev Dashboard**, and name it `Order Source Tracker`.
2. In its first version, turn **Embed app in Shopify admin** off, give it the one scope `read_orders`, and release it. The app URL can stay as it is.
3. If Shopify asks for it, go to **Settings → Access requests → Protected customer data access** and select customer data only, not name, email, phone or address.
4. Install the app on the store.
5. Keep the app's **Settings** page open. It shows the Client ID and the Client secret.

## 2. Add the secrets in GitHub

In this repository, go to **Settings → Secrets and variables → Actions → New repository secret**, and add:

| Name | Value |
| --- | --- |
| `CLIENT_ID` | The app's Client ID |
| `CLIENT_SECRET` | The app's Client secret |
| `VIEW_KEY` | The key of the department link: 40 or more random characters |

To make a `VIEW_KEY`, run this in PowerShell. It puts a new key on the clipboard:

```powershell
$b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | % { $_.ToString('x2') }) | Set-Clipboard
```

Paste it into the secret, and also save it in a password manager, because GitHub never shows a secret again. Do not send these values in a chat or an email, or add them to a file here. Do not make up a short key: the locked files are public, so a weak key could be guessed.

## 3. Start it

1. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Go to **Actions → Update the tracker → Run workflow**. The first run copies the last 59 days, which can take several minutes.
3. The department link is the Pages address followed by `#key=` and the `VIEW_KEY`:
   `https://<account>.github.io/order-source-tracker/#key=<VIEW_KEY>`

Anyone with the full link can read the orders. Send it only to the department.

## 4. Banner and strip clicks

Orders from the opening popup are recognised without any change. For the banners, strips, footer links and footer keywords ("Popular Searches"), the theme needs one small file. In the footer, only links that lead to products, collections or product searches count. Try it on a copy of the theme first.

1. In Shopify admin, go to **Online Store → Themes → Edit code**.
2. Under **Snippets**, add `banner-clicks` and paste in all of `banner-clicks.liquid`.
3. In `layout/theme.liquid`, add `{% render 'banner-clicks' %}` just before `</body>`.
4. Click a banner in the shop, add a product to the cart and place a test order. The order in Shopify shows `_banner_clicks` under its additional details.

Mention in the shop's privacy policy that clicks on banners and footer links are saved with the order.

## Good to know

- **How fresh:** the update starts every 5 minutes at best. GitHub starts it later when it is busy. The page looks for new data every minute.
- **History:** it starts with the last 59 days, because Shopify limits apps to 60 days of past orders. From then on it keeps everything.
- **What it cannot show:** the total number of clicks or popup views, visitors who did not buy, and buyers' names. An order number opens the order in Shopify, where staff can see the buyer.
- **Buy now:** orders placed with the product page's "Buy it now" button skip the cart, so they may miss their banner click. Their source is still shown.
- **To change the department link, or if the key is lost:** the key in use is the secret `TRACKER_KEY`; the workflow also tries `NEW_VIEW_KEY` as the former key. Put the new key in `NEW_VIEW_KEY`, then in `.github/workflows/update.yml` swap the two names on the `VIEW_KEY` and `OLD_VIEW_KEY` lines. The next run opens the data with the former key and locks it with the new one. Never replace the key in use directly. Afterwards, open the new link and check that orders show.
- **Backup:** once a day a locked copy goes to the branch `data`. It is only readable with the `VIEW_KEY`. Do not lose the key.
- **If updates stop:** look at the **Actions** tab. GitHub emails the account owner when a run fails.
- **A new banner or strip:** add it to `PARTS` in `banner-clicks.liquid`, and its name to `PROMOS` in `page.html`.
