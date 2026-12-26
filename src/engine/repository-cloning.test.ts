import { expect, it } from "vitest";
import { cloneAddress } from "./repository-cloning.js";

// Each form an `origin` on GitHub can have, and one address path in its place.
it.each([
  ["git@github.com:acme/shop.git", "git@github.com:acme/loyalty-api.git"],
  ["git@github.com:acme/shop", "git@github.com:acme/loyalty-api"],
  ["ssh://git@github.com/acme/shop.git", "ssh://git@github.com/acme/loyalty-api.git"],
  ["ssh://git@ssh.github.com:443/acme/shop.git", "ssh://git@ssh.github.com:443/acme/loyalty-api.git"],
  ["https://github.com/acme/shop.git", "https://github.com/acme/loyalty-api.git"],
  ["https://github.com/acme/shop/", "https://github.com/acme/loyalty-api"],
  ["work-github:acme/shop.git", "work-github:acme/loyalty-api.git"],
  ["https://ada@github.com/acme/shop.git", "https://github.com/acme/loyalty-api.git"],
  ["https://ada:t0ken@github.com/acme/shop.git", "https://github.com/acme/loyalty-api.git"],
])("clones from %s's own form of address, without a name or token in a web address", (origin, address) => {
  expect(cloneAddress(origin, "acme/loyalty-api")).toBe(address);
});
it("gives nothing for an origin that is a folder", () => expect(cloneAddress("/srv/git/shop.git", "acme/loyalty-api")).toBeUndefined());
