import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { PROVINCE_PAGES } from "@/lib/provincePages";

interface Props {
  to: string;
  children: ReactNode;
  /** Of the link and of the text that takes its place. */
  className?: string;
  /** Only of the link. */
  linkClass?: string;
  "aria-current"?: "page";
}

/** A link to the page of a province, or only its name while those pages are parked. */
export function ProvincePageLink({ to, children, className = "", linkClass = "", ...rest }: Props) {
  if (!PROVINCE_PAGES) return <span className={className || undefined}>{children}</span>;
  return (
    <Link to={to} className={`${className} ${linkClass}`.trim()} {...rest}>
      {children}
    </Link>
  );
}
