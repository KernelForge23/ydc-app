// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { clearAccessCode, getAccessCode, setAccessCode } from "./access-code";

describe("access-code storage", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("stores the code in sessionStorage only and trims spaces", () => {
    expect(getAccessCode()).toBe("");
    setAccessCode("  demo-code  ");
    expect(getAccessCode()).toBe("demo-code");
    expect(window.localStorage.length).toBe(0);
    expect(window.location.search).toBe("");
  });

  it("clears storage on blank input or clearAccessCode", () => {
    setAccessCode("secret");
    setAccessCode("   ");
    expect(getAccessCode()).toBe("");

    setAccessCode("secret-2");
    clearAccessCode();
    expect(getAccessCode()).toBe("");
  });
});
