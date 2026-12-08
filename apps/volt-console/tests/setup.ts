/**
 * Suite-wide environment. The critics make three extra model calls per deliverable, and the mocked-API tests assert on
 * exactly the requests they scripted, so they are off by default here. tests/critique.test.ts exercises the runner with
 * an injected client instead.
 */
process.env.VOLT_CRITICS = "off";
