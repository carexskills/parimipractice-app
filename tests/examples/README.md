# Example Playwright specs (course material)

These specs show the technique for each challenge on the Challenge map. They target the live training copy by default:

```bash
npm i -D @playwright/test && npx playwright install chromium
BASE_URL=https://parimipractice.sites.tab.bot npx playwright test tests/examples
```

`tests/e2e/verify.mjs` is the full smoke run used to verify every feature (49 checks).
