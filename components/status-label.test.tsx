// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  LINK_STATUS_ORDER,
  LINK_STATUS_STYLES,
  StatusLabel,
} from "./status-label";

describe("StatusLabel", () => {
  it("renders every status with its own word and a line sample", () => {
    const words = new Set<string>();

    for (const status of LINK_STATUS_ORDER) {
      const { container, unmount } = render(<StatusLabel status={status} />);
      const expected = LINK_STATUS_STYLES[status];

      expect(screen.getByText(expected.label)).toBeTruthy();
      words.add(expected.label);

      const line = container.querySelector("svg line");
      expect(line).not.toBeNull();
      expect(line?.getAttribute("stroke-width")).toBe(String(expected.strokeWidth));
      expect(line?.getAttribute("stroke-dasharray")).toBe(
        expected.strokeDasharray ?? null,
      );

      unmount();
    }

    expect(words.size).toBe(5);
  });

  it("uses compact wording on the map for limited evidence", () => {
    render(<StatusLabel status="limited" compact />);
    expect(screen.getByText("Limited")).toBeTruthy();
    expect(screen.queryByText("Limited evidence")).toBeNull();
  });

  it("distinguishes every status without relying on colour alone", () => {
    const signatures = LINK_STATUS_ORDER.map((status) => {
      const style = LINK_STATUS_STYLES[status];
      return `${style.label}|${style.strokeWidth}|${style.pattern}`;
    });
    expect(new Set(signatures).size).toBe(5);

    // The two caution labels share colour, so their line patterns must differ.
    expect(LINK_STATUS_STYLES.limited.pattern).not.toBe(
      LINK_STATUS_STYLES.disputed.pattern,
    );
    // The two muted labels share colour, so their line patterns must differ.
    expect(LINK_STATUS_STYLES.checking.pattern).not.toBe(
      LINK_STATUS_STYLES.unproven.pattern,
    );
  });

  it("does not contain raw hex colour codes", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(
      resolve(process.cwd(), "components/status-label.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("app/dev/page", () => {
  it("calls notFound() in production", async () => {
    const notFoundMock = vi.fn(() => {
      throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
    });
    vi.doMock("next/navigation", () => ({ notFound: notFoundMock }));
    vi.stubEnv("NODE_ENV", "production");

    try {
      vi.resetModules();
      const { default: DevPreviewPage } = await import("@/app/dev/page");
      expect(() => DevPreviewPage()).toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
      expect(notFoundMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
      vi.doUnmock("next/navigation");
      vi.resetModules();
    }
  });
});
