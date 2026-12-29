# Store listing: English

Draft. Nothing is published. Checked against the code with both alias services, addy.io and
SimpleLogin.

## Name

Identity Firewall

17 characters. Limit: 75 (Chrome), 50 (AMO). Comes from `public/_locales/en/messages.json`.

## Summary

### Chrome Web Store

Comes from `public/_locales/en/messages.json`, so it can't be edited in the dashboard.

```text
Decide what each website gets to know about you: real, generated or nothing, field by field. Local encrypted vault.
```

115 of 132 characters.

### Firefox (AMO)

```text
Choose what each website gets from you: your real data, a generated value, an identity or nothing, field by field. Your details stay in an encrypted vault in your browser. Optional e-mail aliases with your own addy.io or SimpleLogin account.
```

241 of 250 characters. AMO does not accept links in the summary.

## Description: Chrome Web Store (plain text)

```text
Many signup forms ask for more than they need. Identity Firewall lets you answer each field on your own terms: send your real value, send a generated one that stays the same for that site, send the made-up data of an identity you created, or send nothing.

What you can do

- Keep your details in an encrypted vault inside your browser. It opens with a passphrase of at least 12 characters, or with a passkey if you turn that on, and locks itself after inactivity (30 seconds by default).
- Fill forms from the toolbar popup, or from the small buttons next to each recognized field and above the form. Those in-page buttons only write an alias, a generated value or an identity's made-up data, never your real data.
- Create identities: sets of made-up data for Germany, the United States, the United Kingdom, France or Brazil, with fixed values. Mark one as the default or choose "Always ask". A Brazilian identity's phone number is not reserved for fiction and may belong to someone.
- Set a default answer for each kind of data.
- Get asked about every field on a built-in list of government and financial domains, and on any site you choose. The list is not complete.
- Save and fill logins per site, and generate random passwords, also in the password field of a form.
- See what each site received and which form fields you submitted. The record keeps field names, not what you typed.
- Create one e-mail alias per site with your own addy.io or SimpleLogin account (optional).
- Export an encrypted backup that restores into an empty vault, or merges into an existing one after a preview.

Fields it recognizes: first and last name, birth date, national ID, gender, e-mail, phone, website, address, company and job title, plus custom fields you name yourself (answered in the popup).

Your real data is written into a page only after you click, unless you turn on the automatic fill. A generated national ID is a CPF with valid check digits, so it may match a real person's number. Use it only to test your own apps.

Your data

The extension reads the structure of forms on the pages you visit. When you submit a form it can record the field names and capture the login you typed: a notice on the page saves it after a few seconds unless you discard it. The vault is encrypted. Settings and the optional diagnostic log are not. The record of submitted fields is cleaned, but that is not a guarantee: a field label can still carry a name, an address or other short text.

The project has no server and no accounts, and the extension has no analytics and no ads. The extension connects to app.addy.io or app.simplelogin.io only if you connect your own account there, and only to the service you connected. That service then receives your API key and the address of each site you create an alias for.

What it doesn't do

It does not make you anonymous. It does not hide your IP address, browser fingerprint, DNS lookups, cookies or network traffic, and it is not a VPN or a tracker blocker. A site keeps whatever you send it. A hostile page can still capture a value written into a field you can't see. Forms inside frames are not detected, and forms added after the page loads work only through the in-page buttons. It does not create passkeys for websites and does not sync between devices.

The interface is in English.

Free and open source (AGPL-3.0): https://github.com/icaromol/identity-firewall
```

## Description: Firefox (AMO)

Use the Chrome text with this one change (the passkey unlock does not work in Firefox):

```text
- Keep your details in an encrypted vault inside your browser. It opens with a passphrase of at least 12 characters and locks itself after inactivity (30 seconds by default).
```

## Screenshot captions

The images in [images/](images/) carry an English title. AMO takes a caption per image.

1. An alias or a generated value, right next to the field. Aliases use your own addy.io or SimpleLogin account.
2. Real, generated or nothing, field by field.
3. What each site got from you.
4. Your details, with a rule for each.
5. Encrypted backup, in a file you keep.

## Other fields

| Field | Value |
| --- | --- |
| Category | Privacy & Security |
| Language | English |
| Homepage | https://github.com/icaromol/identity-firewall |
| Support | https://github.com/icaromol/identity-firewall/issues |
| Privacy policy | https://github.com/icaromol/identity-firewall/blob/main/PRIVACY.md (AMO asks for the text pasted in) |
| License (AMO) | AGPL-3.0-only |
| Mature content | No |

Single purpose, permission justifications, data usage ticks and reviewer notes are in
[chrome-web-store.md](chrome-web-store.md) and [firefox-amo.md](firefox-amo.md).
