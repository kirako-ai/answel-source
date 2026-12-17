import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { X } from "../../icons";
import {
  AvatarStack,
  Badge,
  Button,
  ClientLogo,
  Header,
  IconButton,
  Launcher,
  Row,
  TabBar,
  getInitials,
} from ".";

describe("widget base components", () => {
  it("renders a pill button with its variant and a typed default", () => {
    render(
      <Button variant="outline" size="sm" block>
        Send
      </Button>
    );
    const button = screen.getByRole("button", { name: "Send" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass(
      "answel-btn",
      "answel-btn-outline",
      "answel-btn-sm",
      "answel-btn-block"
    );
  });

  it("gives an icon button its accessible name", () => {
    render(<IconButton label="Close" icon={<X />} />);
    expect(screen.getByRole("button", { name: "Close" })).toHaveClass("answel-icon-btn");
  });

  it("renders badges in mono caps variants", () => {
    render(
      <Badge variant="ok" dot>
        Resolved
      </Badge>
    );
    const badge = screen.getByText("Resolved");
    expect(badge).toHaveClass("answel-badge", "answel-badge-ok");
    expect(badge.querySelector(".answel-badge-dot")).not.toBeNull();
  });

  it("makes a row a button only when it opens something", () => {
    const onClick = vi.fn();
    render(
      <>
        <Row title="Billing" description="12 articles" chevron onClick={onClick} />
        <Row title="Static" />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: /Billing/ }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByText("Static").closest(".answel-row")?.tagName).toBe("DIV");
  });

  it("builds initials from the first and last words", () => {
    expect(getInitials("Sarah Martin")).toBe("SM");
    expect(getInitials("  ines  de la  Rosa ")).toBe("IR");
    expect(getInitials("Tom")).toBe("T");
    expect(getInitials("")).toBe("");
    render(
      <AvatarStack people={[{ name: "A B" }, { name: "C D" }, { name: "E F" }, { name: "G" }]} />
    );
    expect(screen.getByText("AB")).toBeInTheDocument();
    expect(screen.queryByText("G")).toBeNull();
  });

  it("shows the client logo, else the first letter of its name, else nothing", () => {
    const { container, rerender } = render(
      <ClientLogo logoUrl="https://x.test/logo.png" name="Lumen" />
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "https://x.test/logo.png");
    rerender(<ClientLogo name="lumen" />);
    expect(container.textContent).toBe("L");
    rerender(<ClientLogo name="  " />);
    expect(container.firstChild).toBeNull();
  });

  it("renders the header with back, logo, status line and close", () => {
    const onBack = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <Header
        title="Lumen"
        logo={{ name: "Lumen" }}
        status={{ text: "Typically replies in 2 minutes", tone: "online" }}
        onBack={onBack}
        onClose={onClose}
        closeTestId="widget-close-button"
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByTestId("widget-close-button"));
    expect(onBack).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(container.querySelector(".answel-back")).not.toBeNull();
    expect(container.querySelector(".answel-close")).not.toBeNull();
    expect(container.querySelector(".answel-logo")?.textContent).toBe("L");
    expect(screen.getByText("Typically replies in 2 minutes")).toBeInTheDocument();
  });

  it("announces unread messages on the launcher and caps the pill at 99+", () => {
    const { rerender } = render(<Launcher onClick={vi.fn()} unreadCount={0} />);
    expect(screen.getByTestId("widget-launcher")).toHaveAccessibleName("Open chat widget");
    rerender(<Launcher onClick={vi.fn()} unreadCount={120} />);
    expect(screen.getByTestId("widget-launcher")).toHaveAccessibleName(
      "Open chat widget, 120 unread messages"
    );
    expect(screen.getByText("99+")).toHaveClass("answel-unread-badge");
  });

  it("marks the active tab and shows count pills above 0", () => {
    const onChange = vi.fn();
    render(
      <TabBar
        items={[
          { id: "home", label: "Home", icon: null },
          { id: "messages", label: "Messages", icon: null, count: 2 },
          { id: "help", label: "Help", icon: null, count: 0 },
        ]}
        activeId="home"
        onChange={onChange}
      />
    );
    expect(screen.getByRole("button", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Help" })).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("button", { name: /Messages/ }));
    expect(onChange).toHaveBeenCalledWith("messages");
    expect(screen.getByText("2")).toHaveClass("answel-nav-badge");
  });
});
