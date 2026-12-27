# Security

Please do not open a public issue for a vulnerability. Use **Security → Report a vulnerability** in this repository, and describe the version, the steps and the effect.

Only the latest state of the `main` branch receives fixes.

Things worth knowing when you run the application:

- The development server listens on this computer only. With `HOST=0.0.0.0` everyone on the network can use it, including the API keys in `.env`.
- API keys belong in `.env`, which Git ignores. They are used on the server and are never sent to the browser.
- The desktop app reads and writes projects only in the save folder and in files the user picked.
- The Windows files are not code-signed.
