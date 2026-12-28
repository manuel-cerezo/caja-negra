import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Parada } from "./Parada";

afterEach(() => vi.useRealTimers());

it("avisa de un dato parado con su motivo, y calla si va en plazo", () => {
  vi.useFakeTimers({ now: new Date("2026-12-28T12:00:00Z") });
  const { rerender } = render(<Parada id="trafico" hasta="2026-12-16" />);
  expect(screen.getByRole("status")).toHaveTextContent("Este dato se quedó en el 16 de diciembre de 2026");
  expect(screen.getByRole("status")).toHaveTextContent(/último es del 17 de diciembre.*No sabemos si dejó de salir por eso/);
  rerender(<Parada id="trafico" hasta="2026-12-27" />);
  expect(screen.queryByRole("status")).toBeNull();
});
