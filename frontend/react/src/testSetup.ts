// Runs before every test file. The demo remembers the chosen identity for the tab (sessionStorage),
// so each test starts on the access screen unless it sets an identity itself.
import { afterEach } from "vitest";

afterEach(() => {
  if (typeof sessionStorage !== "undefined") sessionStorage.clear();
});
